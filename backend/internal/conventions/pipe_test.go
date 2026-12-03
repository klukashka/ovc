package conventions_test

import (
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"slices"
	"sort"
	"strconv"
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
		{pipeSchedulerFile, "scheduledHarness"}, {pipeSchedulerFile, "newScheduledHarness"}, {pipeWriteTimeout, stalledHarnessName},
	},
	"stalledSocket": {
		{pipeWriteTimeout, "stalledSocket"},
		{pipeWriteTimeout, "TestAStalledWriteClosesWith4429WhenItsTimerFires"},
		{pipeWriteTimeout, "TestAListenerLossDuringAStalledWriteStillSends1012"},
		{pipeWriteTimeout, "TestAStalledSocketClosedByAListenerLossIsDroppedWithoutReading"},
	},
	"signalStalledSocket": {
		{pipeWriteTimeout, "signalStalledSocket"},
		{pipeWriteTimeout, "awaitStalledWrite"},
		{pipeWriteTimeout, "fireWriteTimersUntilClosed"},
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

type pipeScope struct {
	inAPI   bool
	netName string
}

func netImportName(parsed *ast.File) string {
	for _, spec := range parsed.Imports {
		path, err := strconv.Unquote(spec.Path.Value)
		if err != nil || path != "net" {
			continue
		}
		if spec.Name != nil {
			return spec.Name.Name
		}
		return "net"
	}
	return ""
}

func unkeyedTuning(literal *ast.CompositeLit) bool {
	name, ok := literal.Type.(*ast.Ident)
	if !ok || name.Name != "liveTuning" {
		return false
	}
	return slices.ContainsFunc(literal.Elts, func(element ast.Expr) bool {
		_, keyed := element.(*ast.KeyValueExpr)
		return !keyed
	})
}

func guardedName(node ast.Node, scope pipeScope) (string, bool) {
	switch typed := node.(type) {
	case *ast.SelectorExpr:
		if receiver, ok := typed.X.(*ast.Ident); ok && scope.netName != "" && receiver.Name == scope.netName && typed.Sel.Name == "Pipe" {
			return netPipeName, true
		}
	case *ast.CompositeLit:
		return "pipeSockets", scope.inAPI && unkeyedTuning(typed)
	case *ast.Ident:
		if scope.netName == "." && typed.Name == "Pipe" {
			return netPipeName, true
		}
		_, guarded := pipeSites[typed.Name]
		return typed.Name, guarded && scope.inAPI
	}
	return "", false
}

func pipeUsesIn(file string, parsed *ast.File) []pipeUse {
	scope := pipeScope{inAPI: filepath.ToSlash(filepath.Dir(file)) == apiDirectory, netName: netImportName(parsed)}
	var uses []pipeUse
	for _, declaration := range parsed.Decls {
		function := ""
		if typed, ok := declaration.(*ast.FuncDecl); ok {
			function = typed.Name.Name
		}
		ast.Inspect(declaration, func(node ast.Node) bool {
			if name, ok := guardedName(node, scope); ok {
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
		pipeHarnessFile: "package api_test\nimport \"net\"\nfunc dial() { net.Pipe() }\n",
		apiDirectory + "/chat_test.go": "package api_test\nimport \"net\"\n" +
			"func TestChat() { net.Pipe(); newLiveHarness(liveTuning{pipeSockets: true}) }\n" +
			"func TestUnkeyed() { newLiveHarness(liveTuning{nil, nil, false, false, true}) }\n",
		pipeDeliveryFile:  "package api_test\nfunc TestOther() { h.dial(h.pipes.dial) }\n",
		pipeSchedulerFile: "package api_test\nfunc TestScheduled() { scheduledHarness(true) }\n",
		pipeWriteTimeout: "package api_test\nfunc TestNew() { newStalledHarness(); scheduledHarness(true) }\n" +
			"func TestReuse() { h.stalledSocket(); h.signalStalledSocket() }\n",
		"internal/realtime/socket.go":              "package realtime\nimport \"net\"\nfunc open() { net.Pipe() }\n",
		"internal/realtime/alias.go":               "package realtime\nimport n \"net\"\nfunc aliased() { n.Pipe() }\n",
		"internal/realtime/dot.go":                 "package realtime\nimport . \"net\"\nfunc dotted() { Pipe() }\n",
		"internal/realtime/other.go":               "package realtime\nfunc unrelated() { net.Pipe() }\n",
		"internal/adapters/listener/pipes_test.go": "package listener_test\nfunc TestPipes() { pipes := 1; _ = pipes }\n",
	})

	refused := refusedPipeUses(uses)

	want := []string{
		"internal/api/chat_test.go TestChat net.Pipe",
		"internal/api/chat_test.go TestChat pipeSockets",
		"internal/api/chat_test.go TestUnkeyed pipeSockets",
		"internal/api/realtime_delivery_test.go TestOther pipes",
		"internal/api/realtime_scheduler_test.go TestScheduled scheduledHarness",
		"internal/api/realtime_write_timeout_test.go TestNew newStalledHarness",
		"internal/api/realtime_write_timeout_test.go TestNew scheduledHarness",
		"internal/api/realtime_write_timeout_test.go TestReuse signalStalledSocket",
		"internal/api/realtime_write_timeout_test.go TestReuse stalledSocket",
		"internal/realtime/alias.go aliased net.Pipe",
		"internal/realtime/dot.go dotted net.Pipe",
		"internal/realtime/socket.go open net.Pipe",
	}
	if !slices.Equal(refused, want) {
		t.Fatalf("the guard refused %v, want %v", refused, want)
	}
}
