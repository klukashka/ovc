package org.bigbluebutton.web.controllers

import grails.core.GrailsApplication
import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.time.Duration
import java.util.concurrent.ExecutionException
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import org.bigbluebutton.api.MeetingService

class OvcWhiteboardController {
    static allowedMethods = [list: 'POST', save: 'POST', open: 'POST']
    private static final int LIMIT = (8 << 20) + 4096
    private static final Semaphore SLOTS = new Semaphore(4)

    GrailsApplication grailsApplication
    MeetingService meetingService
    OvcWhiteboardTransportService ovcWhiteboardTransportService

    def list() { forwardWhiteboardRequest('list') }
    def save() { forwardWhiteboardRequest('save') }
    def open() { forwardWhiteboardRequest('open') }

    private void forwardWhiteboardRequest(String action) {
        response.setHeader('Cache-Control', 'no-store')
        response.setHeader('X-Content-Type-Options', 'nosniff')
        String origin = grailsApplication.config.getProperty('ovc.whiteboards.origin', String)
        if (!origin) {
            render status: 404
            return
        }
        if (request.getHeader('Origin') != origin || request.getHeader('Sec-Fetch-Site') != 'same-origin') {
            render status: 403
            return
        }
        String proof = request.getHeader('X-OVC-Board-Proof')
        if (proof == null || !(proof ==~ /[A-Za-z0-9_-]{43}/)) {
            render status: 404
            return
        }
        String token = request.getHeader('X-OVC-Meet-Session')
        if (token == null || !(token ==~ /[a-z0-9]{16}/) || request.getSession(false)?.getAttribute(token) != token) {
            render status: 404
            return
        }
        def providerSession = meetingService.getUserSessionWithSessionToken(token)
        if (providerSession == null || !'MODERATOR'.equalsIgnoreCase(providerSession.role) || providerSession.guest || providerSession.bot) {
            render status: 404
            return
        }
        def room = meetingService.getMeeting(providerSession.meetingID)
        if (room == null || !room.isRunning() || room.isForciblyEnded() || room.isBreakout()) {
            render status: 404
            return
        }
        def participant = room.getUserById(providerSession.internalUserId)
        if (participant == null || participant.externalUserId != providerSession.externUserID ||
                !'MODERATOR'.equalsIgnoreCase(participant.role)) {
            render status: 404
            return
        }
        if (!(request.contentType ==~ /application\/json(?:;.*)?/)) {
            render status: 415
            return
        }
        if (!SLOTS.tryAcquire()) {
            render status: 429
            return
        }
        try {
            relay(action, room, providerSession, proof)
        } finally {
            SLOTS.release()
        }
    }

    private void relay(String action, def room, def providerSession, String proof) {
        byte[] raw = request.inputStream.readNBytes(LIMIT + 1)
        if (raw.length > LIMIT) {
            render status: 413
            return
        }
        Object payload
        try {
            payload = new JsonSlurper().parse(raw)
        } catch (groovy.json.JsonException ignored) {
            render status: 400
            return
        }
        if (!(payload instanceof Map)) {
            render status: 400
            return
        }
        Map forwarded = [
            meeting: room.externalId,
            create_time: room.createTime,
            participant: providerSession.externUserID,
            browser_proof: proof,
        ]
        if (action == 'save') {
            forwarded.title = payload.title
            forwarded.snapshot = payload.snapshot
        } else if (action == 'open') {
            forwarded.board = payload.board
        }
        try {
            def transport = ovcWhiteboardTransportService.connection()
            def call = HttpRequest.newBuilder(transport.url.resolve("/internal/whiteboards/${action}"))
                .timeout(Duration.ofSeconds(40))
                .header('Content-Type', 'application/json')
                .POST(HttpRequest.BodyPublishers.ofString(JsonOutput.toJson(forwarded)))
                .build()
            def pending = transport.client.sendAsync(call, HttpResponse.BodyHandlers.ofByteArray())
            try {
                def answer = pending.get(42, TimeUnit.SECONDS)
                byte[] body = answer.body()
                if (body.length > LIMIT) {
                    render status: 502
                } else {
                    if (action == 'open' && answer.statusCode() == 200) {
                        String copy = answer.headers().firstValue('X-OVC-Board-Id').orElse('')
                        if (copy ==~ /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/) {
                            response.setHeader('X-OVC-Board-Id', copy)
                        }
                        String retained = answer.headers().firstValue('X-OVC-Board-Retained').orElse('')
                        if (retained == 'true' || retained == 'false') {
                            response.setHeader('X-OVC-Board-Retained', retained)
                        }
                    }
                    if (body.length == 0) {
                        render status: answer.statusCode()
                    } else {
                        render status: answer.statusCode(), contentType: 'application/json', encoding: 'UTF-8',
                            text: new String(body, StandardCharsets.UTF_8)
                    }
                }
            } finally {
                if (!pending.isDone()) {
                    pending.cancel(true)
                }
            }
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt()
            render status: 503
        } catch (IOException | IllegalArgumentException | java.security.GeneralSecurityException | TimeoutException | ExecutionException ignored) {
            log.warn('Whiteboard service is unavailable')
            render status: 503
        }
    }
}
