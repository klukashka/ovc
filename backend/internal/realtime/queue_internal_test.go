package realtime

import (
	"bytes"
	"context"
	"errors"
	"testing"
	"testing/synctest"
	"time"
)

func TestShutdownWaitsForTheSecondReleaseAfterTheFirstFails(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		gateway := &Gateway{}
		failure := errors.New("first release failed")
		first := &account{presence: presence{revision: 1, failed: failure}}
		second := &account{presence: presence{revision: 1, changed: make(chan struct{})}}
		targets := []presenceTarget{{account: first, revision: 1}, {account: second, revision: 1}}
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		defer cancel()
		result := make(chan error, 1)

		go func() { result <- gateway.waitForPresenceTargets(ctx, targets, true) }()
		synctest.Wait()
		returnedEarly := len(result) != 0
		gateway.mu.Lock()
		second.persisted = second.revision
		close(second.changed)
		second.changed = make(chan struct{})
		gateway.mu.Unlock()
		err := <-result

		if returnedEarly || !errors.Is(err, failure) || ctx.Err() != nil {
			t.Fatalf("returned before second release: %t, result: %v, context: %v", returnedEarly, err, ctx.Err())
		}
	})
}

func TestShutdownRetainsReleaseFailureAtTheSharedDeadline(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		gateway := &Gateway{}
		failure := errors.New("first release failed")
		first := &account{presence: presence{revision: 1, failed: failure}}
		second := &account{presence: presence{revision: 1, changed: make(chan struct{})}}
		targets := []presenceTarget{{account: first, revision: 1}, {account: second, revision: 1}}
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		defer cancel()

		err := gateway.waitForPresenceTargets(ctx, targets, true)

		if !errors.Is(err, failure) || !errors.Is(err, context.DeadlineExceeded) {
			t.Fatalf("expected the first failure and the shared deadline, got %v", err)
		}
	})
}

func filledQueue(frames int, size int) (*outbound, bool) {
	queue := &outbound{}
	accepted := true
	for range frames {
		accepted = queue.push(bytes.Repeat([]byte{'x'}, size)) && accepted
	}
	return queue, accepted
}

func TestOutboundQueueRefusesBeyond256FramesOr1MiB(t *testing.T) {
	t.Parallel()
	byCount, countAccepted := filledQueue(maxQueuedFrames, 10)
	byBytes, bytesAccepted := filledQueue(4, maxQueuedBytes/4)

	extraFrame := byCount.push([]byte{'y'})
	extraByte := byBytes.push([]byte{'y'})
	first, _ := byCount.pop()
	afterPop := byCount.push([]byte{'z'})

	if !countAccepted || !bytesAccepted {
		t.Fatal("a queue refused a frame inside its bounds")
	}
	if extraFrame || extraByte {
		t.Fatalf("the 257th frame was accepted: %t; the byte beyond 1 MiB was accepted: %t", extraFrame, extraByte)
	}
	if len(first) != 10 || !afterPop {
		t.Fatal("a popped frame did not free its slot")
	}
}
