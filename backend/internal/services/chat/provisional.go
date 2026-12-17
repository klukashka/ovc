package chat

import (
	"context"
	"fmt"
	"log/slog"
	"slices"

	"ovc/backend/internal/domain"
	"ovc/backend/internal/repositories"
)

const provisionalBatch = 100

func (s *Service) SuspendProvisionalMembers(ctx context.Context) error {
	var after *domain.ChannelID
	for {
		var more bool
		err := s.deps.Store.WithTx(ctx, func(repos repositories.Repositories) error {
			locked, err := repos.Channels.LockProvisional(ctx, after, provisionalBatch)
			if err != nil || len(locked) == 0 {
				return err
			}
			ids := make([]domain.ChannelID, 0, len(locked))
			for _, channel := range locked {
				ids = append(ids, channel.ID)
			}
			now, err := s.deps.Clock.InstantWithin(ctx, repos.TestClock)
			if err != nil {
				return err
			}
			suspended, err := repos.Channels.SuspendProvisional(ctx, ids, now)
			if err != nil {
				return err
			}
			repos.AfterCommit(ctx, func(ctx context.Context) {
				logMembershipAccess(ctx, s.deps.Logger, locked, reconciled{suspended: suspended})
			})
			after = &ids[len(ids)-1]
			more = len(ids) == provisionalBatch
			return nil
		})
		if err != nil {
			return fmt.Errorf("suspend provisional chat members: %w", err)
		}
		if !more {
			return nil
		}
	}
}

func logMembershipAccess(ctx context.Context, logger *slog.Logger, locked []repositories.LockedChannel, outcome reconciled) {
	if len(outcome.suspended) == 0 && len(outcome.lifted) == 0 {
		return
	}
	links := make(map[domain.ChannelID]domain.RelationshipID, len(locked))
	for _, channel := range locked {
		if channel.RelationshipID != nil {
			links[channel.ID] = *channel.RelationshipID
		}
	}
	attributes := func(member repositories.Membership) []slog.Attr {
		return []slog.Attr{slog.String("channel_id", member.Channel.String()), slog.String("user_id", member.User.String()), slog.String("relationship_id", links[member.Channel].String())}
	}
	for _, member := range outcome.suspended {
		cause := "provisional"
		if slices.Contains(outcome.reclaimed, member) {
			cause = "reclaim"
		}
		logger.LogAttrs(ctx, slog.LevelInfo, "chat.member.suspended", append(attributes(member), slog.String("cause", cause))...)
	}
	for _, member := range outcome.lifted {
		logger.LogAttrs(ctx, slog.LevelInfo, "chat.member.lifted", attributes(member)...)
	}
}
