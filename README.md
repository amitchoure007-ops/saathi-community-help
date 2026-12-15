# Saathi — Career Roots Solution

Saathi is a mobile-friendly community, social network, jobs, property, services, and buy/sell marketplace. The static client is published with GitHub Pages; Supabase provides authentication, shared data, and private storage.

## Features

- Phone OTP registration and sign-in
- Public member profiles, follows, posts, stories, likes, comments, saved posts, and sharing
- Buy/sell listings, recruitment, property, construction, services, and career/education listings
- Listing photos, direct seller calls, private messages, and activity notifications
- Job seeker profiles and private PDF resumes
- Search, community filters, themes, and responsive navigation
- Admin moderation, reports, and member suspension, protected by database roles and RLS
- Saathi Guide AI function, with a daily per-user request quota

## Connect a Supabase project

1. Create a Supabase project and enable **Phone** authentication. Configure an SMS provider and permitted redirect URLs for the GitHub Pages origin.
2. Run `supabase-schema.sql` in the Supabase SQL Editor.
3. Open the website's **Admin** section and enter the project's URL and public anon/publishable key. Never enter a `service_role` key in the browser.
4. Register your own phone number, then grant your account the initial admin role in the SQL Editor:

   ```sql
   insert into public.admin_roles (user_id)
   select id from auth.users where phone = '+91YOUR_MOBILE_NUMBER'
   on conflict do nothing;
   ```

5. To enable the AI guide, set the provider secret in Supabase and deploy its Edge Function from the repository root:

   ```sh
   supabase secrets set OPENAI_API_KEY=your-provider-key OPENAI_MODEL=gpt-4o-mini
   supabase functions deploy saathi-guide --project-ref your-project-ref
   ```

   The provider key stays in Supabase and is never sent to the browser. The AI guide requires a signed-in user and is limited to 40 requests per account per day.

Until Supabase and SMS are configured, account-dependent features display setup/sign-in requirements instead of pretending local demo content is shared or published.
