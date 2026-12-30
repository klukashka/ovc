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

	h := historyReading(raw, now)
	repeated, partial := historyReading(duplicate, now), historyReading(raw[:5], now)

	if h == nil || string(h.body) != "[[600,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]]" || h.validAt(now+300) {
		t.Fatal("wrong retention")
	}
	if repeated != nil || partial != nil {
		t.Fatal("accepted duplicate or partial bucket")
	}
}
