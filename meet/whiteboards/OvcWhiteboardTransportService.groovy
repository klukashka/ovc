package org.bigbluebutton.web.controllers

import grails.core.GrailsApplication
import java.net.http.HttpClient
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyStore
import java.security.cert.CertificateFactory
import java.time.Duration
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory

class OvcWhiteboardTransportService {
    GrailsApplication grailsApplication
    private Map transport

    synchronized Map connection() {
        if (transport != null) {
            return transport
        }
        def settings = grailsApplication.config
        URI url = URI.create(settings.getProperty('ovc.whiteboards.internalUrl', String, ''))
        if (url.scheme != 'https' || !url.host || url.port <= 0 || url.userInfo || url.rawQuery || url.rawFragment || url.path) {
            throw new IllegalArgumentException('Invalid whiteboard bridge origin')
        }
        Path passwordFile = Path.of(settings.getProperty('ovc.whiteboards.identityPasswordFile', String, ''))
        char[] password = Files.readString(passwordFile).strip().toCharArray()
        try {
            KeyStore identity = KeyStore.getInstance('PKCS12')
            Files.newInputStream(Path.of(settings.getProperty('ovc.whiteboards.identityFile', String, ''))).withCloseable {
                identity.load(it, password)
            }
            KeyManagerFactory keys = KeyManagerFactory.getInstance(KeyManagerFactory.defaultAlgorithm)
            keys.init(identity, password)
            KeyStore roots = KeyStore.getInstance(KeyStore.defaultType)
            roots.load(null, null)
            def factory = CertificateFactory.getInstance('X.509')
            Files.newInputStream(Path.of(settings.getProperty('ovc.whiteboards.serverCAFile', String, ''))).withCloseable {
                roots.setCertificateEntry('whiteboards', factory.generateCertificate(it))
            }
            TrustManagerFactory trust = TrustManagerFactory.getInstance(TrustManagerFactory.defaultAlgorithm)
            trust.init(roots)
            SSLContext tls = SSLContext.getInstance('TLSv1.3')
            tls.init(keys.keyManagers, trust.trustManagers, null)
            transport = [
                url: url,
                client: HttpClient.newBuilder()
                    .sslContext(tls)
                    .connectTimeout(Duration.ofSeconds(4))
                    .followRedirects(HttpClient.Redirect.NEVER)
                    .build(),
            ]
            return transport
        } finally {
            Arrays.fill(password, (char) 0)
        }
    }
}
