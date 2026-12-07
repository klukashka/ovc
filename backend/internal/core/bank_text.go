package core

import (
	"fmt"
	"time"

	"ovc/backend/internal/domain"
)

func VariantTitle(language domain.Language, at time.Time, zone *time.Location) string {
	local := at.In(zone)
	if language == domain.LanguageEnglish {
		return fmt.Sprintf("Variant of %d %s %d", local.Day(), englishMonths[local.Month()-1], local.Year())
	}
	return fmt.Sprintf("Вариант от %d %s %d", local.Day(), russianGenitiveMonths[local.Month()-1], local.Year())
}
