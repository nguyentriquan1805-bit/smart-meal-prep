-- Never infer human approval from legacy/demo SELLING status.
UPDATE recipes SET status='DRAFT'
WHERE status IN ('SELLING','APPROVED') AND (reviewed_at IS NULL OR reviewed_by IS NULL);
