package schemas

import "github.com/danielgtaylor/huma/v2"

type FinanceReport struct {
	Current  FinanceMonth     `json:"current"`
	Previous FinanceMonth     `json:"previous"`
	Forecast *FinanceForecast `json:"forecast"`
}

func (FinanceReport) TransformSchema(_ huma.Registry, schema *huma.Schema) *huma.Schema {
	return nullableReferences(schema, "forecast")
}

type FinanceMonth struct {
	Month           string `json:"month"`
	Earned          int64  `json:"earned"`
	Received        int64  `json:"received"`
	CorrectionsUp   int64  `json:"corrections_up"`
	CorrectionsDown int64  `json:"corrections_down"`
	OtherIncome     int64  `json:"other_income"`
	Expenses        int64  `json:"expenses"`
	Net             int64  `json:"net"`
	Held            int64  `json:"held"`
	Cancelled       int64  `json:"cancelled"`
	LoadMinutes     int64  `json:"load_minutes"`
}

type FinanceForecast struct {
	Amount         int64 `json:"amount"`
	Lessons        int64 `json:"lessons"`
	Unpriced       int64 `json:"unpriced"`
	AwaitingCharge int64 `json:"awaiting_charge"`
}
