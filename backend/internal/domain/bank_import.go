package domain

import (
	"regexp"
	"strings"
	"time"
	"unicode"
)

type BankImportRunID [16]byte

func (id BankImportRunID) String() string {
	return formatUUID(id)
}

type BankPictureState string

const (
	BankPictureStaged BankPictureState = "staged"
	BankPictureMoved  BankPictureState = "moved"
	BankPictureFailed BankPictureState = "failed"
)

type BankImportSkip string

const (
	BankSkipLineTooLong    BankImportSkip = "line_too_long"
	BankSkipMalformed      BankImportSkip = "malformed"
	BankSkipSourceKey      BankImportSkip = "source_key"
	BankSkipFieldTooLong   BankImportSkip = "field_too_long"
	BankSkipMarkup         BankImportSkip = "markup"
	BankSkipAnswerType     BankImportSkip = "answer_type"
	BankSkipBlocks         BankImportSkip = "blocks"
	BankSkipUnknownNode    BankImportSkip = "unknown_node"
	BankSkipRetiredNode    BankImportSkip = "retired_node"
	BankSkipPlace          BankImportSkip = "place"
	BankSkipPictureName    BankImportSkip = "picture_name"
	BankSkipPictureMissing BankImportSkip = "picture_missing"
	BankSkipPictureType    BankImportSkip = "picture_type"
	BankSkipPictureLarge   BankImportSkip = "picture_too_large"
	BankSkipTombstoned     BankImportSkip = "tombstoned"
	BankSkipTakenDown      BankImportSkip = "taken_down"
)

var BankImportSkips = []BankImportSkip{
	BankSkipLineTooLong, BankSkipMalformed, BankSkipSourceKey, BankSkipFieldTooLong, BankSkipMarkup, BankSkipAnswerType, BankSkipBlocks,
	BankSkipUnknownNode, BankSkipRetiredNode, BankSkipPlace, BankSkipPictureName, BankSkipPictureMissing, BankSkipPictureType,
	BankSkipPictureLarge, BankSkipTombstoned, BankSkipTakenDown,
}

type BankNodeChange string

const (
	BankNodeAdded   BankNodeChange = "add"
	BankNodeRenamed BankNodeChange = "rename"
	BankNodeRetired BankNodeChange = "retire"
)

const (
	BankImportMaxLineBytes                 = 10 << 20
	BankImportPictureMaxBytes              = PromptImageMaxBytes
	BankImportResourceMaxBytes             = 25 << 20
	BankImportTaskResourceMaxBytes         = 50 << 20
	BankImportBlockResourceLimit           = 3
	BankStructureFileMaxBytes              = 1 << 20
	BankSourceKeyMaxRunes                  = 200
	BankSourceNameMaxRunes                 = 200
	BankNodeNameMaxRunes                   = 200
	BankStructureMaxLines                  = BankTaskLineMax
	BankStructureCountMax                  = 10
	BankStorageLockNamespace               = 0x4f564342
	BankStorageLockKey                     = 1
	BankPictureMoveTimeout                 = time.Minute
	BankPictureClaimLease                  = UploadDeadlineCeiling + UploadAgeAfterDeadline
	BankImportKeyPrefix                    = "bank/"
	JobBankPictureMove             JobName = "bank.picture_move"
)

var (
	bankSourceKeyPattern = regexp.MustCompile(`^[A-Za-z0-9._:-]{1,200}$`)
	bankSlugPattern      = regexp.MustCompile(`^[a-z0-9-]{1,64}$`)
	tagLikeMarkup        = regexp.MustCompile(`<[A-Za-z/!?]`)
)

func ValidBankSourceKey(key string) bool {
	return bankSourceKeyPattern.MatchString(key) && strings.Trim(key, ".") != ""
}

func ValidBankSlug(slug string) bool {
	return bankSlugPattern.MatchString(slug)
}

func ContainsTagLikeMarkup(text string) bool {
	return tagLikeMarkup.MatchString(text)
}

func ControlOrFormat(character rune) bool {
	return unicode.IsControl(character) || unicode.Is(unicode.Cf, character)
}

func ValidBankNodeName(name string) bool {
	runes := 0
	for _, character := range name {
		if ControlOrFormat(character) {
			return false
		}
		runes++
	}
	return runes >= 1 && runes <= BankNodeNameMaxRunes && strings.TrimSpace(name) != "" && !ContainsTagLikeMarkup(name)
}

func BankImportBlockTypeAllowed(blockType BlockType) bool {
	return blockType == BlockInstruction || blockType.Question()
}
