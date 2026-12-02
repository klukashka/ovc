//go:build stalled_write_measurement

package api_test

import (
	"context"
	"errors"
	"net"
	"os"
	"runtime"
	"sync"
	"syscall"
	"testing"
	"time"

	"ovc/backend/internal/adapters/clock"
)

const (
	measuredFrameSize   = 100
	measuredWriteWindow = 200 * time.Millisecond
	measuredByteCap     = 4 << 20
)

type sendBufferPlacement string

const (
	sendBufferOnListener   sendBufferPlacement = "listener"
	sendBufferOnConnection sendBufferPlacement = "connection"
	sendBufferOnBoth       sendBufferPlacement = "both"
)

type stalledWriteReading struct {
	bytesWritten int
	sendBuffer   int
	receive      int
}

func measurementListener(t *testing.T, placement sendBufferPlacement) net.Listener {
	t.Helper()
	config := net.ListenConfig{}
	if placement == sendBufferOnListener || placement == sendBufferOnBoth {
		config.Control = func(_ string, _ string, raw syscall.RawConn) error {
			var setErr error
			if err := raw.Control(func(descriptor uintptr) {
				setErr = syscall.SetsockoptInt(int(descriptor), syscall.SOL_SOCKET, syscall.SO_SNDBUF, smallSocketBuffer)
			}); err != nil {
				return err
			}
			return setErr
		}
	}
	bound, err := config.Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := bound.Close(); err != nil && !errors.Is(err, net.ErrClosed) {
			t.Error(err)
		}
	})
	return bound
}

func measuredPair(t *testing.T, placement sendBufferPlacement) (*net.TCPConn, *net.TCPConn) {
	t.Helper()
	bound := measurementListener(t, placement)
	accepted := make(chan net.Conn, 1)
	failed := make(chan error, 1)
	go func() {
		conn, err := bound.Accept()
		if err != nil {
			failed <- err
			return
		}
		accepted <- conn
	}()
	dialed, err := smallReceiveBuffer().DialContext(t.Context(), "tcp", bound.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	var server net.Conn
	select {
	case server = <-accepted:
	case err := <-failed:
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for _, conn := range []net.Conn{server, dialed} {
			if err := conn.Close(); err != nil && !errors.Is(err, net.ErrClosed) {
				t.Error(err)
			}
		}
	})
	serverTCP, serverOK := server.(*net.TCPConn)
	clientTCP, clientOK := dialed.(*net.TCPConn)
	if !serverOK || !clientOK {
		t.Fatal(errAcceptedNotTCP)
	}
	if placement == sendBufferOnConnection || placement == sendBufferOnBoth {
		if err := serverTCP.SetWriteBuffer(smallSocketBuffer); err != nil {
			t.Fatal(err)
		}
	}
	return serverTCP, clientTCP
}

func writeUntilBlocked(t *testing.T, server *net.TCPConn) int {
	t.Helper()
	frame := make([]byte, measuredFrameSize)
	written := 0
	for written < measuredByteCap {
		if err := server.SetWriteDeadline(clock.System{}.Now().Add(measuredWriteWindow)); err != nil {
			t.Fatal(err)
		}
		count, err := server.Write(frame)
		written += count
		if errors.Is(err, os.ErrDeadlineExceeded) {
			return written
		}
		if err != nil {
			t.Fatal(err)
		}
	}
	return written
}

func loadEveryProcessor(t *testing.T) {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	var spinning sync.WaitGroup
	for range runtime.GOMAXPROCS(0) {
		spinning.Add(1)
		go func() {
			defer spinning.Done()
			for ctx.Err() == nil {
				runtime.Gosched()
			}
		}()
	}
	t.Cleanup(func() {
		cancel()
		spinning.Wait()
	})
}

func measureStalledWrite(t *testing.T, placement sendBufferPlacement) stalledWriteReading {
	t.Helper()
	server, client := measuredPair(t, placement)
	written := writeUntilBlocked(t, server)
	sendBuffer, err := socketBufferSize(server, syscall.SO_SNDBUF)
	if err != nil {
		t.Fatal(err)
	}
	receive, err := socketBufferSize(client, syscall.SO_RCVBUF)
	if err != nil {
		t.Fatal(err)
	}
	return stalledWriteReading{bytesWritten: written, sendBuffer: sendBuffer, receive: receive}
}

func TestStalledWriteSendBufferMeasurement(t *testing.T) {
	for _, loaded := range []bool{false, true} {
		for _, placement := range []sendBufferPlacement{sendBufferOnListener, sendBufferOnConnection, sendBufferOnBoth} {
			name := string(placement) + "-idle"
			if loaded {
				name = string(placement) + "-loaded"
			}
			t.Run(name, func(t *testing.T) {
				if loaded {
					loadEveryProcessor(t)
				}

				reading := measureStalledWrite(t, placement)

				t.Logf("stalled-write measurement: placement=%s loaded=%t bytes_before_block=%d frames_of_%d=%d server_SO_SNDBUF=%d client_SO_RCVBUF=%d",
					placement, loaded, reading.bytesWritten, measuredFrameSize, reading.bytesWritten/measuredFrameSize, reading.sendBuffer, reading.receive)
				if reading.bytesWritten == 0 || reading.bytesWritten >= measuredByteCap {
					t.Fatalf("no blocked write measured: %d bytes written", reading.bytesWritten)
				}
			})
		}
	}
}
