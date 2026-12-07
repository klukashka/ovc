package domain

import (
	"encoding/binary"
	"fmt"
	"io"
)

type BankBasketEntryID [16]byte

func (id BankBasketEntryID) String() string {
	return formatUUID(id)
}

type BankBuildMode string

const (
	BankBuildBasket BankBuildMode = "basket"
	BankBuildDraw   BankBuildMode = "draw"
	BankBuildFull   BankBuildMode = "full"
)

type BankBasketChange string

const (
	BankBasketAdd     BankBasketChange = "add"
	BankBasketRemove  BankBasketChange = "remove"
	BankBasketReorder BankBasketChange = "reorder"
	BankBasketClear   BankBasketChange = "clear"
)

type BankBuildRefusal string

const (
	BankBuildTooManyBlocks BankBuildRefusal = "too_many_blocks"
	BankBuildTooLarge      BankBuildRefusal = "too_large"
	BankBuildBudget        BankBuildRefusal = "budget"
	BankBuildChanged       BankBuildRefusal = "changed"
)

const (
	BankBasketMaxEntries          = 100
	BankDrawRowsMax               = 40
	BankDrawCountMax              = 10
	BankDrawCandidates            = 2000
	BankCopyTargetBasketBuild     = "basket_build"
	bankShuffleBound          int = 1 << 31
)

type BankDrawCandidate struct {
	Bank BankKind
	ID   EntityID
}

func ShuffleBankDraw(random io.Reader, candidates []BankDrawCandidate) ([]BankDrawCandidate, error) {
	shuffled := append([]BankDrawCandidate(nil), candidates...)
	for index := len(shuffled) - 1; index > 0; index-- {
		chosen, err := uniformBelow(random, index+1)
		if err != nil {
			return nil, err
		}
		shuffled[index], shuffled[chosen] = shuffled[chosen], shuffled[index]
	}
	return shuffled, nil
}

func uniformBelow(random io.Reader, bound int) (int, error) {
	if bound <= 0 || bound > bankShuffleBound {
		return 0, fmt.Errorf("draw bound %d outside the shuffle's range", bound)
	}
	limit := int64(bankShuffleBound - bankShuffleBound%bound)
	for {
		var buffer [4]byte
		if _, err := io.ReadFull(random, buffer[:]); err != nil {
			return 0, fmt.Errorf("read the draw's random source: %w", err)
		}
		value := int64(binary.BigEndian.Uint32(buffer[:]) >> 1)
		if value < limit {
			return int(value % int64(bound)), nil
		}
	}
}
