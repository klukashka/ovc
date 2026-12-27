package webpush

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"errors"
)

const (
	ContentEncoding = "aes128gcm"

	saltSize        = 16
	p256PublicSize  = 65
	recordSize      = 4096
	headerSize      = saltSize + 4 + 1 + p256PublicSize
	delimiter       = 0x02
	paddedPlainSize = 128
)

func Encrypt(payload, receiverKey, auth []byte) ([]byte, error) {
	if len(payload) == 0 || len(payload) >= paddedPlainSize {
		return nil, errors.New("invalid push payload size")
	}
	receiver, err := ecdh.P256().NewPublicKey(receiverKey)
	if err != nil || len(auth) != saltSize {
		return nil, errors.New("invalid push subscription key material")
	}

	sender, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return nil, errors.New("could not generate push encryption key")
	}
	var salt [saltSize]byte
	if _, err := rand.Read(salt[:]); err != nil {
		return nil, errors.New("could not generate push encryption salt")
	}

	var plaintext [paddedPlainSize]byte
	copy(plaintext[:], payload)
	plaintext[len(payload)] = delimiter
	return sealRecord(plaintext[:], sender, receiver, salt, auth)
}

func sealRecord(plaintext []byte, sender *ecdh.PrivateKey, receiver *ecdh.PublicKey, salt [saltSize]byte, auth []byte) ([]byte, error) {
	senderPublic := sender.PublicKey().Bytes()
	aead, nonce, err := recordCipher(sender, receiver, salt, auth, receiver.Bytes(), senderPublic)
	if err != nil {
		return nil, err
	}

	body := make([]byte, 0, headerSize+len(plaintext)+aead.Overhead())
	body = append(body, salt[:]...)
	body = binary.BigEndian.AppendUint32(body, recordSize)
	body = append(body, p256PublicSize)
	body = append(body, senderPublic...)
	return aead.Seal(body, nonce, plaintext, nil), nil
}

func recordCipher(private *ecdh.PrivateKey, peer *ecdh.PublicKey, salt [saltSize]byte, auth, receiverPublic, senderPublic []byte) (cipher.AEAD, []byte, error) {
	shared, err := private.ECDH(peer)
	if err != nil {
		return nil, nil, errors.New("could not derive push shared secret")
	}

	info := "WebPush: info\x00" + string(receiverPublic) + string(senderPublic)
	ikm, err := hkdf.Key(sha256.New, shared, auth, info, 32)
	if err != nil {
		return nil, nil, errors.New("could not derive push key material")
	}
	key, err := hkdf.Key(sha256.New, ikm, salt[:], "Content-Encoding: aes128gcm\x00", 16)
	if err != nil {
		return nil, nil, errors.New("could not derive push content key")
	}
	nonce, err := hkdf.Key(sha256.New, ikm, salt[:], "Content-Encoding: nonce\x00", 12)
	if err != nil {
		return nil, nil, errors.New("could not derive push content nonce")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, nil, errors.New("could not initialize push content cipher")
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, nil, errors.New("could not initialize push record cipher")
	}
	return aead, nonce, nil
}
