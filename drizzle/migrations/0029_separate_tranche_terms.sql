-- First call date, denominations and registration become separate per tranche.
-- Later tranches displayed Tranche A's value where they had none of their own: record that displayed value once,
-- with its status record, so nothing visible changes. An existing key (even blank) is never touched.
ALTER TABLE public.deals DISABLE TRIGGER USER;

DO $$
DECLARE
  d record; t jsonb; tranches jsonb; state jsonb; i int; k text; changed boolean;
  paths text[] := ARRAY[
    'x:firstCallDate',
    'IssuanceDataGroup/Issuance/SpecifiedDenomination/Value',
    'IssuanceDataGroup/Issuance/MinimumDenomination/Value',
    'IssuanceDataGroup/Issuance/IntegralMultiples/Value',
    'IssuanceDataGroup/Issuance/SellingRestrictions/REGS/RegSCode',
    'IssuanceDataGroup/Issuance/SellingRestrictions/RULE144A',
    'IssuanceDataGroup/Issuance/SellingRestrictions/SEC_Registered'];
BEGIN
  FOR d IN SELECT id, bdt_state, deal_workspace FROM public.deals
    WHERE jsonb_typeof(bdt_state->'f') = 'object' AND jsonb_typeof(deal_workspace->'tranches') = 'array'
      AND jsonb_array_length(deal_workspace->'tranches') > 1
    FOR UPDATE
  LOOP
    tranches := d.deal_workspace->'tranches'; state := d.bdt_state; changed := false;
    FOR i IN 1 .. jsonb_array_length(tranches) - 1 LOOP
      t := tranches->i;
      IF jsonb_typeof(t->'values') IS DISTINCT FROM 'object' THEN t := jsonb_set(t, '{values}', '{}'); END IF;
      FOREACH k IN ARRAY paths LOOP
        IF coalesce(state->'f'->>k, '') = '' OR (t->'values') ? k THEN CONTINUE; END IF;
        t := jsonb_set(t, ARRAY['values', k], state->'f'->k);
        IF state->'fieldMeta' ? k AND NOT (state->'fieldMeta') ? ('tranche:' || (t->>'id') || ':' || k) THEN
          state := jsonb_set(state, ARRAY['fieldMeta', 'tranche:' || (t->>'id') || ':' || k], state->'fieldMeta'->k);
        END IF;
        changed := true;
      END LOOP;
      tranches := jsonb_set(tranches, ARRAY[i::text], t);
    END LOOP;
    IF changed THEN
      UPDATE public.deals SET deal_workspace = jsonb_set(d.deal_workspace, '{tranches}', tranches), bdt_state = state WHERE id = d.id;
    END IF;
  END LOOP;
END $$;

ALTER TABLE public.deals ENABLE TRIGGER USER;