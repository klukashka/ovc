package api_test

import (
	"context"
	"errors"
	"fmt"
	"net"
	"slices"
	"sync"
	"syscall"
)

const smallSocketBuffer = 4096

var errAcceptedNotTCP = errors.New("the test server accepted a connection that is not TCP")

type socketBuffers struct {
	mu       sync.Mutex
	servers  []*net.TCPConn
	clients  []*net.TCPConn
	refusals []error
}

type smallSendBufferListener struct {
	net.Listener
	buffers *socketBuffers
}

func (l smallSendBufferListener) Accept() (net.Conn, error) {
	for {
		conn, err := l.Listener.Accept()
		if err != nil {
			return nil, err
		}
		accepted, refusal := withSmallSendBuffer(conn)
		if refusal == nil {
			l.buffers.mu.Lock()
			l.buffers.servers = append(l.buffers.servers, accepted)
			l.buffers.mu.Unlock()
			return accepted, nil
		}
		l.buffers.mu.Lock()
		l.buffers.refusals = append(l.buffers.refusals, refusal)
		l.buffers.mu.Unlock()
	}
}

func withSmallSendBuffer(conn net.Conn) (*net.TCPConn, error) {
	accepted, ok := conn.(*net.TCPConn)
	if !ok {
		return nil, errors.Join(errAcceptedNotTCP, conn.Close())
	}
	if err := accepted.SetWriteBuffer(smallSocketBuffer); err != nil {
		return nil, errors.Join(err, accepted.Close())
	}
	return accepted, nil
}

func (b *socketBuffers) acceptRefusals() []error {
	b.mu.Lock()
	defer b.mu.Unlock()
	return slices.Clone(b.refusals)
}

func (b *socketBuffers) smallReceiveDial(ctx context.Context, network string, address string) (net.Conn, error) {
	conn, err := smallReceiveBuffer().DialContext(ctx, network, address)
	if err != nil {
		return nil, err
	}
	if dialed, ok := conn.(*net.TCPConn); ok {
		b.mu.Lock()
		b.clients = append(b.clients, dialed)
		b.mu.Unlock()
	}
	return conn, nil
}

func socketBufferSize(conn *net.TCPConn, option int) (int, error) {
	raw, err := conn.SyscallConn()
	if err != nil {
		return 0, err
	}
	size := 0
	var readErr error
	if err := raw.Control(func(descriptor uintptr) {
		size, readErr = syscall.GetsockoptInt(int(descriptor), syscall.SOL_SOCKET, option)
	}); err != nil {
		return 0, err
	}
	return size, readErr
}

func openBufferSizes(conns []*net.TCPConn, option int) ([]int, []string) {
	sizes := []int{}
	failures := []string{}
	for _, conn := range conns {
		size, err := socketBufferSize(conn, option)
		switch {
		case errors.Is(err, net.ErrClosed):
		case err != nil:
			failures = append(failures, err.Error())
		case !slices.Contains(sizes, size):
			sizes = append(sizes, size)
		}
	}
	slices.Sort(sizes)
	return sizes, failures
}

func (b *socketBuffers) report() string {
	b.mu.Lock()
	servers := slices.Clone(b.servers)
	clients := slices.Clone(b.clients)
	b.mu.Unlock()
	sendSizes, sendFailures := openBufferSizes(servers, syscall.SO_SNDBUF)
	receiveSizes, receiveFailures := openBufferSizes(clients, syscall.SO_RCVBUF)
	return fmt.Sprintf("open server sockets' SO_SNDBUF %v (read failures %q), open client sockets' SO_RCVBUF %v (read failures %q)",
		sendSizes, sendFailures, receiveSizes, receiveFailures)
}
