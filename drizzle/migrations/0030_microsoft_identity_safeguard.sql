CREATE FUNCTION public.guard_microsoft_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,auth AS $$
BEGIN
 IF NEW.provider <> 'azure' THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM auth.identities WHERE user_id=NEW.user_id) OR EXISTS(SELECT 1 FROM auth.users WHERE id=NEW.user_id AND COALESCE(encrypted_password,'') <> '') THEN RAISE EXCEPTION 'Microsoft sign-in cannot link to an existing IssuePort account. Use your password.'; END IF;
 IF COALESCE(NEW.identity_data->>'email_verified','false') <> 'true' THEN RAISE EXCEPTION 'Microsoft email is not verified'; END IF;
 IF COALESCE(NEW.identity_data->>'iss','') !~ '^https://login[.]microsoftonline[.]com/[0-9a-f-]+/v2[.]0/?$' OR NEW.identity_data->>'iss' LIKE '%9188040d-6c67-4c5b-b112-36a304b66dad%' THEN RAISE EXCEPTION 'A Microsoft work or school account is required'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_microsoft_identity() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER issueport_guard_microsoft_identity BEFORE INSERT ON auth.identities FOR EACH ROW EXECUTE FUNCTION public.guard_microsoft_identity();