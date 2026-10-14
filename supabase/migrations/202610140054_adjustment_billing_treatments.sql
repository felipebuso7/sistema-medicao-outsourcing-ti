-- The accounting sign remains in adjustment_type. EARLY_RETURN adds a
-- business treatment: credit the unused portion in its own competence and
-- stop recurring billing in later competencies for the same asset.
alter type public.adjustment_type add value if not exists 'EARLY_RETURN';
