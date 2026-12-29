-- 200: a message from DubGrid across the top of the web app, until a date.
--
-- It goes to every organization or to chosen ones, and to everyone in them,
-- only managers, or only Super Admins. The server alone reads and writes both
-- tables. A message sent to chosen organizations that are all gone reaches
-- nobody, never everybody.

CREATE TABLE IF NOT EXISTS public.platform_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 280),
  audience TEXT NOT NULL CHECK (audience IN ('everyone', 'managers', 'super_admins')),
  every_organization BOOLEAN NOT NULL,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ NOT NULL,
  stopped_at TIMESTAMPTZ,
  stopped_by UUID,
  CHECK (ends_at > created_at),
  CHECK ((stopped_at IS NULL) = (stopped_by IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_platform_messages_showing
  ON public.platform_messages (ends_at) WHERE stopped_at IS NULL;

CREATE TABLE IF NOT EXISTS public.platform_message_organizations (
  message_id UUID NOT NULL REFERENCES public.platform_messages(id) ON DELETE CASCADE,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  PRIMARY KEY (message_id, org_id)
);
CREATE INDEX IF NOT EXISTS idx_platform_message_organizations_org
  ON public.platform_message_organizations (org_id);
DROP TRIGGER IF EXISTS trg_refuse_org_id_change ON public.platform_message_organizations;
CREATE TRIGGER trg_refuse_org_id_change BEFORE UPDATE OF org_id ON public.platform_message_organizations
  FOR EACH ROW EXECUTE FUNCTION public.refuse_org_id_change();

ALTER TABLE public.platform_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_message_organizations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_messages, public.platform_message_organizations
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.platform_messages TO service_role;
GRANT SELECT, INSERT ON public.platform_message_organizations TO service_role;
COMMENT ON TABLE public.platform_messages IS
  'Messages DubGrid shows across the top of the web app until a date.';
COMMENT ON TABLE public.platform_message_organizations IS
  'The organizations a message was sent to, when it was not sent to all of them.';

-- Both halves are saved together, so a message never shows without its organizations.
CREATE OR REPLACE FUNCTION public.send_platform_message(
  p_body TEXT,
  p_audience TEXT,
  -- Null for every organization.
  p_org_ids UUID[],
  p_ends_at TIMESTAMPTZ,
  p_sent_by UUID
) RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  IF cardinality(p_org_ids) = 0 THEN
    RAISE EXCEPTION 'MESSAGE_WITHOUT_ORGANIZATIONS';
  END IF;
  INSERT INTO platform_messages (body, audience, every_organization, ends_at, created_by)
  VALUES (btrim(p_body), p_audience, p_org_ids IS NULL, p_ends_at, p_sent_by)
  RETURNING id INTO v_id;
  INSERT INTO platform_message_organizations (message_id, org_id)
  SELECT DISTINCT v_id, org_id FROM unnest(p_org_ids) AS org_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.send_platform_message(TEXT, TEXT, UUID[], TIMESTAMPTZ, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_platform_message(TEXT, TEXT, UUID[], TIMESTAMPTZ, UUID)
  TO service_role;
