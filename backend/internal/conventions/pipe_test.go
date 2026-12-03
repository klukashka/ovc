package conventions_test

import (
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"testing"
)

const (
	apiDirectory       = "internal/api"
	pipeHarnessFile    = apiDirectory + "/realtime_harness_test.go"
	pipeSchedulerFile  = apiDirectory + "/realtime_scheduler_test.go"
	pipeWriteTimeout   = apiDirectory + "/realtime_write_timeout_test.go"
	pipeDeliveryFile   = apiDirectory + "/realtime_delivery_test.go"
	anyFunction        = "*"
	netPipeName        = "net.Pipe"
	slowConsumerTest   = "TestSlowConsumerIsClosedWith4429"
	stalledHarnessName = "newStalledHarness"
)

type pipeSite struct {
	file     string
	function string
}

type pipeUse struct {
	file     string
	function string
	name     string
}

var pipeSites = map[string][]pipeSite{
	netPipeName:     {{pipeHarnessFile, anyFunction}},
	"pipeListener":  {{pipeHarnessFile, anyFunction}},
	"pipeServer":    {{pipeHarnessFile, anyFunction}},
	"addressedConn": {{pipeHarnessFile, anyFunction}},
	"pipeSockets":   {{pipeHarnessFile, anyFunction}, {pipeSchedulerFile, "scheduledHarness"}, {pipeDeliveryFile, slowConsumerTest}},
	"pipes":         {{pipeHarnessFile, anyFunction}, {pipeWriteTimeout, "stalledSocket"}, {pipeDeliveryFile, slowConsumerTest}},
	"scheduledHarness": {
		{pipeSchedulerFile, anyFunction}, {pipeWriteTimeout, stalledHarnessName},
	},
	stalledHarnessName: {
		{pipeWriteTimeout, stalledHarnessName},
		{pipeWriteTimeout, "TestAStalledWriteClosesWith4429WhenItsTimerFires"},
		{pipeWriteTimeout, "TestAListenerLossDuringAStalledWriteStillSends1012"},
		{pipeWriteTimeout, "TestAStalledSocketClosedByAListenerLossIsDroppedWithoutReading"},
	},
}

func pipeUseAllowed(use pipeUse) bool {
	return slices.ContainsFunc(pipeSites[use.name], func(site pipeSite) bool {
		return site.file == use.file && (site.function == anyFunction || site.function == use.function)
	})
}

func guardedName(node ast.Node, inAPI bool) (string, bool) {
	switch typed := node.(type) {
	case *ast.SelectorExpr:
		if receiver, ok := typed.X.(*ast.Ident); ok && receiver.Name == "net" && typed.Sel.Name == "Pipe" {
			return netPipeName, true
		}
	case *ast.Ident:
		_, guarded := pipeSites[typed.Name]
		return typed.Name, guarded && inAPI
	}
	return "", false
}

func pipeUsesIn(file string, parsed *ast.File) []pipeUse {
	inAPI := filepath.ToSlash(filepath.Dir(file)) == apiDirectory
	var uses []pipeUse
	for _, declaration := range parsed.Decls {
		function := ""
		if typed, ok := declaration.(*ast.FuncDecl); ok {
			function = typed.Name.Name
		}
		ast.Inspect(declaration, func(node ast.Node) bool {
			if name, ok := guardedName(node, inAPI); ok {
				uses = append(uses, pipeUse{file: file, function: function, name: name})
			}
			return true
		})
	}
	return uses
}

func refusedPipeUses(uses []pipeUse) []string {
	var refused []string
	for _, use := range uses {
		if !pipeUseAllowed(use) {
			refused = append(refused, use.file+" "+use.function+" "+use.name)
		}
	}
	sort.Strings(refused)
	return slices.Compact(refused)
}

func backendPipeUses(t *testing.T) []pipeUse {
	t.Helper()
	var uses []pipeUse
	for _, path := range sourceFiles(t, ".go") {
		parsed, err := parser.ParseFile(token.NewFileSet(), path, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		relative, err := filepath.Rel(backendRoot, path)
		if err != nil {
			t.Fatal(err)
		}
		uses = append(uses, pipeUsesIn(filepath.ToSlash(relative), parsed)...)
	}
	return uses
}

func syntheticPipeUses(t *testing.T, sources map[string]string) []pipeUse {
	t.Helper()
	var uses []pipeUse
	for file, source := range sources {
		parsed, err := parser.ParseFile(token.NewFileSet(), file, source, 0)
		if err != nil {
			t.Fatal(err)
		}
		uses = append(uses, pipeUsesIn(file, parsed)...)
	}
	return uses
}

func TestOnlyTheFourBackpressureTestsUseThePipe(t *testing.T) {
	uses := backendPipeUses(t)

	refused := refusedPipeUses(uses)

	if len(refused) > 0 {
		t.Fatalf("only the four realtime backpressure tests of ADR-0009 item 18 may use the pipe: %s", strings.Join(refused, ", "))
	}
	if !slices.Contains(uses, pipeUse{file: pipeHarnessFile, function: "dial", name: netPipeName}) ||
		!slices.Contains(uses, pipeUse{file: pipeDeliveryFile, function: slowConsumerTest, name: "pipeSockets"}) {
		t.Fatal("the pipe harness or the slow-consumer test no longer uses the pipe, so the guard checks nothing")
	}
}

func TestThePipeGuardRefusesOtherUses(t *testing.T) {
	uses := syntheticPipeUses(t, map[string]string{
		pipeHarnessFile:                            "package api_test\nfunc dial() { net.Pipe() }\n",
		apiDirectory + "/chat_test.go":             "package api_test\nfunc TestChat() { net.Pipe(); newLiveHarness(liveTuning{pipeSockets: true}) }\n",
		pipeDeliveryFile:                           "package api_test\nfunc TestOther() { h.dial(h.pipes.dial) }\n",
		pipeWriteTimeout:                           "package api_test\nfunc TestNew() { newStalledHarness(); scheduledHarness(true) }\n",
		"internal/realtime/socket.go":              "package realtime\nfunc open() { net.Pipe() }\n",
		"internal/adapters/listener/pipes_test.go": "package listener_test\nfunc TestPipes() { pipes := 1; _ = pipes }\n",
	})

	refused := refusedPipeUses(uses)

	want := []string{
		"internal/api/chat_test.go TestChat net.Pipe",
		"internal/api/chat_test.go TestChat pipeSockets",
		"internal/api/realtime_delivery_test.go TestOther pipes",
		"internal/api/realtime_write_timeout_test.go TestNew newStalledHarness",
		"internal/api/realtime_write_timeout_test.go TestNew scheduledHarness",
		"internal/realtime/socket.go open net.Pipe",
	}
	if !slices.Equal(refused, want) {
		t.Fatalf("the guard refused %v, want %v", refused, want)
	}
}
