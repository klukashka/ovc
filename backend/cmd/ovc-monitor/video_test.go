package main

import (
	"encoding/binary"
	"testing"
)

func TestVideoFreshnessAndLimits(t *testing.T) {
	raw := make([]byte, 52)
	binary.BigEndian.PutUint32(raw, 100)
	binary.BigEndian.PutUint32(raw[4:], 80)
	binary.BigEndian.PutUint32(raw[8:], absent)
	binary.BigEndian.PutUint32(raw[40:], 7)
	invalid := append([]byte(nil), raw...)
	binary.BigEndian.PutUint32(invalid[8:], 101)

	v := videoReading(raw, 124)
	future, short, high := videoReading(raw, 99), videoReading(raw[:50], 110), videoReading(invalid, 100)

	if v == nil || string(v.body) != "[100,null,0,0,0,0,0,0,0,7,0,0]" || v.validAt(125) || future != nil || short != nil {
		t.Fatal("video freshness or shape")
	}
	if high != nil {
		t.Fatal("accepted impossible CPU")
	}
}

func TestHistoryWindow(t *testing.T) {
	now := int64(300 * (historySlots + 2))
	raw := make([]byte, 2*rowSize)
	binary.BigEndian.PutUint32(raw, 300)
	binary.BigEndian.PutUint32(raw[rowSize:], 600)
	duplicate := append([]byte(nil), raw...)
	binary.BigEndian.PutUint32(duplicate[rowSize:], 300)

	h := historyReading(raw, now, maxima[:])
	repeated, partial := historyReading(duplicate, now, maxima[:]), historyReading(raw[:5], now, maxima[:])

	if h == nil || string(h.body) != "[[600,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]]" || h.validAt(now+300) {
		t.Fatal("wrong retention")
	}
	if repeated != nil || partial != nil {
		t.Fatal("accepted duplicate or partial bucket")
	}
}

func TestSFUProjection(t *testing.T) {
	raw := make([]byte, 52)
	binary.BigEndian.PutUint32(raw, 300)
	binary.BigEndian.PutUint32(raw[4:], absent)

	v := sfuReading(raw, 344)
	expired, future, short := sfuReading(raw, 345), sfuReading(raw, 299), sfuReading(raw[:51], 300)
	h := historyReading(raw, 600, sfuMaxima[:])

	if v == nil || string(v.body) != "[300,null,0,0,0,0,0,0,0,0,0,0,0]" || expired != nil || future != nil || short != nil || h == nil {
		t.Fatal("SFU shape or freshness")
	}
}

func TestSFUInvalidScore(t *testing.T) {
	raw := make([]byte, 52)
	binary.BigEndian.PutUint32(raw, 300)
	binary.BigEndian.PutUint32(raw[48:], 101)

	bad, badHistory := sfuReading(raw, 300), historyReading(raw, 600, sfuMaxima[:])

	if bad != nil || badHistory != nil {
		t.Fatal("invalid score percentage")
	}
}
