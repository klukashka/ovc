package finance

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"time"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

func (s *Service) MorningSummary(ctx context.Context, now time.Time) (domain.MorningCounts, error) {
	var counts domain.MorningCounts
	zones, err := s.store.Repositories().Finance.MorningZones(ctx)
	if err != nil {
		return counts, err
	}
	for _, name := range zones {
		zone, err := time.LoadLocation(name)
		if err != nil || name == "Local" || name == "" {
			counts.InvalidZones++
			continue
		}
		local := now.In(zone)
		if local.Hour() < domain.MorningStartHour {
			continue
		}
		if err := s.morningZone(ctx, local, &counts); err != nil {
			return counts, err
		}
	}
	return counts, nil
}

func (s *Service) morningZone(ctx context.Context, local time.Time, counts *domain.MorningCounts) error {
	page := repositories.MorningPage{Timezone: local.Location().String(), DayText: local.Format(time.DateOnly), Cutoff: local.UTC().Add(-12 * time.Hour)}
	missed := local.Hour() >= domain.MorningEndHour
	for {
		tutors, err := s.store.Repositories().Finance.MorningTutors(ctx, page)
		if err != nil {
			return err
		}
		if len(tutors) == 0 {
			return nil
		}
		for _, tutor := range tutors {
			claim := repositories.MorningClaim{TutorID: tutor, Timezone: page.Timezone, DayText: page.DayText, MarkedAt: local.UTC(), Cutoff: page.Cutoff}
			var marked bool
			err := s.store.WithTx(ctx, func(repos repositories.Repositories) error {
				var err error
				marked, err = repos.Finance.ClaimMorning(ctx, claim)
				if err != nil || !marked || missed {
					return err
				}
				return s.queueMorning(ctx, repos, claim, local)
			})
			if err != nil {
				return err
			}
			if marked {
				counts.Marked++
				if missed {
					counts.Missed++
				}
			}
			page.AfterID = tutor
		}
	}
}

func (s *Service) queueMorning(ctx context.Context, repos repositories.Repositories, claim repositories.MorningClaim, local time.Time) error {
	times, below, err := repos.Finance.MorningContent(ctx, claim.TutorID, local)
	if err != nil || len(times) == 0 && below == 0 {
		return err
	}
	notice := domain.MorningNotice{Recipient: hex.EncodeToString(claim.TutorID[:]), Zone: claim.Timezone, Date: claim.DayText}
	payload, err := json.Marshal(notice)
	if err != nil {
		return err
	}
	key := string(domain.EventMorningSummary) + ":" + claim.TutorID.String() + ":" + claim.DayText
	return s.queueReminder(ctx, repos, domain.EventMorningSummary, key, payload, claim.MarkedAt)
}
