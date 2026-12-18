-- name: FindFinanceRequest :one
SELECT request_sha256, result_ids FROM finance_requests
WHERE caller_id = @caller_id AND route = @route AND key = @key;

-- name: SaveFinanceRequest :exec
INSERT INTO finance_requests (caller_id, route, key, request_sha256, result_ids, created_at)
VALUES (@caller_id, @route, @key, @request_sha256, @result_ids, @created_at);

-- name: ReadFinanceResultEntries :many
SELECT * FROM ledger_entries
WHERE tutor_id = @tutor_id AND id = ANY(@result_ids::uuid[])
ORDER BY array_position(@result_ids::uuid[], id);

-- name: CleanupFinanceRequests :execrows
DELETE FROM finance_requests WHERE created_at < @before_at;
