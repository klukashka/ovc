package domain

import "time"

type BankTaskID [16]byte

type BankNodeID [16]byte

func (id BankTaskID) String() string {
	return formatUUID(id)
}

func (id BankNodeID) String() string {
	return formatUUID(id)
}

type SharedTaskID [16]byte

func (id SharedTaskID) String() string {
	return formatUUID(id)
}

type SharedTaskState string

const (
	SharedTaskUnlisted  SharedTaskState = "unlisted"
	SharedTaskListed    SharedTaskState = "listed"
	SharedTaskTakenDown SharedTaskState = "taken_down"
)

type SharedTaskTakedownKind string

const (
	SharedTaskTakedownOrdinary SharedTaskTakedownKind = "ordinary"
	SharedTaskTakedownLegal    SharedTaskTakedownKind = "legal"
)

type BankKind string

const (
	BankShared BankKind = "shared"
	BankOwn    BankKind = "own"
)

type BankLimit string

const (
	BankLimitSearches  BankLimit = "searches"
	BankLimitChecks    BankLimit = "checks"
	BankLimitSolutions BankLimit = "solutions"
)

type BankCheckOutcome string

const (
	BankCheckCorrect   BankCheckOutcome = "correct"
	BankCheckIncorrect BankCheckOutcome = "incorrect"
)

const (
	BankSearchPage          = 20
	BankSearchMaxQuery      = 200
	BankSearchesPerMinute   = 30
	BankSearchSlots         = 4
	BankSearchTimeout       = 2 * time.Second
	BankSearchQueueWait     = time.Second
	BankSearchRetryAfter    = 5 * time.Second
	BankChecksPerMinute     = 60
	BankSolutionsPerMinute  = 30
	BankRateWindow          = time.Minute
	BankCheckMaxTextRunes   = 500
	BankCheckMaxOptionCount = 10
)

type BankNodeKind string

const (
	BankNodeSubject BankNodeKind = "subject"
	BankNodeExam    BankNodeKind = "exam"
	BankNodeSection BankNodeKind = "section"
	BankNodeTopic   BankNodeKind = "topic"
)

const (
	BankTaskMaxBlocks = 10
	BankTaskPartMax   = 3
	BankTaskLineMax   = 40
	fieldBankSubject  = "body.subject_id"
	fieldBankSection  = "body.section_id"
	fieldBankTopic    = "body.topic_id"
	fieldBankExam     = "body.exam_id"
	fieldBankPart     = "body.part"
	fieldBankLine     = "body.line"
	FieldBankBlocks   = "body.blocks"
)

type BankNode struct {
	ID       BankNodeID
	Kind     BankNodeKind
	Parent   *BankNodeID
	Exam     *BankNodeID
	Retired  bool
	Position int32
}

type BankPlace struct {
	Subject BankNodeID
	Section BankNodeID
	Topic   BankNodeID
	Exam    *BankNodeID
	Part    *int32
	Line    *int32
}

func (p BankPlace) Nodes() []BankNodeID {
	nodes := []BankNodeID{p.Subject, p.Section, p.Topic}
	if p.Exam != nil {
		nodes = append(nodes, *p.Exam)
	}
	return nodes
}

type BankNodeLookup map[BankNodeID]BankNode

func (l BankNodeLookup) Known(place BankPlace, kept *BankPlace) bool {
	for _, id := range place.Nodes() {
		node, found := l[id]
		if !found {
			return false
		}
		if node.Retired && (kept == nil || !keptNode(*kept, id)) {
			return false
		}
	}
	return true
}

func keptNode(place BankPlace, id BankNodeID) bool {
	for _, kept := range place.Nodes() {
		if kept == id {
			return true
		}
	}
	return false
}

func (l BankNodeLookup) Check(place BankPlace) []FieldIssue {
	var issues []FieldIssue
	subject, section, topic := l[place.Subject], l[place.Section], l[place.Topic]
	if subject.Kind != BankNodeSubject {
		issues = append(issues, FieldIssue{Path: fieldBankSubject, Code: FieldInvalid})
	}
	if section.Kind != BankNodeSection || !sameNode(section.Parent, &place.Subject) || !examScopeMatches(section.Exam, place.Exam) {
		issues = append(issues, FieldIssue{Path: fieldBankSection, Code: FieldInvalid})
	}
	if topic.Kind != BankNodeTopic || !sameNode(topic.Parent, &place.Section) {
		issues = append(issues, FieldIssue{Path: fieldBankTopic, Code: FieldInvalid})
	}
	if place.Exam != nil && l[*place.Exam].Kind != BankNodeExam {
		issues = append(issues, FieldIssue{Path: fieldBankExam, Code: FieldInvalid})
	}
	if place.Part != nil && (place.Exam == nil || *place.Part < 1 || *place.Part > BankTaskPartMax) {
		issues = append(issues, FieldIssue{Path: fieldBankPart, Code: FieldInvalid})
	}
	if place.Line != nil && (place.Exam == nil || *place.Line < 1 || *place.Line > BankTaskLineMax) {
		issues = append(issues, FieldIssue{Path: fieldBankLine, Code: FieldInvalid})
	}
	return issues
}

func examScopeMatches(scope *BankNodeID, exam *BankNodeID) bool {
	return scope == nil || sameNode(scope, exam)
}

func sameNode(left *BankNodeID, right *BankNodeID) bool {
	if left == nil || right == nil {
		return left == nil && right == nil
	}
	return *left == *right
}

func CheckBankBlockCount(count int) []FieldIssue {
	switch {
	case count == 0:
		return []FieldIssue{{Path: FieldBankBlocks, Code: FieldRequired}}
	case count > BankTaskMaxBlocks:
		return []FieldIssue{{Path: FieldBankBlocks, Code: FieldTooMany}}
	}
	return nil
}
