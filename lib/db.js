// Neon Postgres access for real resident claims.
//
// The Vercel project carries POSTGRES_URL and DATABASE_URL (the pooled
// Neon connection string). Locally and in any environment without
// those variables, dbConfigured is false and every caller degrades
// gracefully: the site keeps working with the seeded founding cast
// only, and claims fall back to preview behavior.
//
// This module is server only. The claims and renders API routes are
// the importers; nothing here reaches the client bundle.

import { neon } from "@neondatabase/serverless";

const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;

export const dbConfigured = Boolean(connectionString);

let sqlClient = null;
export function getSql() {
  if (!connectionString) return null;
  if (!sqlClient) sqlClient = neon(connectionString);
  return sqlClient;
}

// Schema is created lazily and the promise is cached, so it runs once
// per cold start. A failure clears the cache so the next request can
// retry instead of being stuck with a rejected promise.
let schemaPromise = null;
export function ensureSchema() {
  const sql = getSql();
  if (!sql) return Promise.resolve(false);
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS claims (
          id serial PRIMARY KEY,
          plot_id text UNIQUE NOT NULL,
          email text NOT NULL,
          resident_name text,
          hometown text,
          country text,
          message text,
          tier_price int,
          puppet jsonb,
          links jsonb NOT NULL DEFAULT '[]'::jsonb,
          embed_url text,
          status text NOT NULL DEFAULT 'claimed',
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      // For databases created before the links and embed columns existed.
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS links jsonb NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS embed_url text`;
      // Render pipeline: generation is automated first (OpenAI, see
      // lib/renderProvider.js) and the concierge queue is the
      // fallback when no key is set or a call fails. Every render
      // passes a QA pass against the Feltville standard and then the
      // binding gate, the resident's own approval of their proof.
      // The claims table carries the render's public state; the
      // renders table is the workshop queue itself.
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS render_status text NOT NULL DEFAULT 'none'`;
      // The active agreement (lib/terms.js): when the
      // resident ticked the Terms box, and which version
      // they agreed to. Rows from before the box existed
      // stay null, which is the truth about them.
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz`;
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS terms_version text`;
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS puppet_image_url text`;
      await sql`
        CREATE TABLE IF NOT EXISTS renders (
          id serial PRIMARY KEY,
          claim_id int REFERENCES claims(id),
          email text NOT NULL,
          photo_data text,
          spec jsonb,
          status text NOT NULL DEFAULT 'queued',
          result_url text,
          rerolls int NOT NULL DEFAULT 0,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`ALTER TABLE renders ADD COLUMN IF NOT EXISTS rerolls int NOT NULL DEFAULT 0`;
      // result_data carries the generated proof as a base64 data URL
      // at v1 scale; Blob storage replaces it when volume demands.
      // provider_error records why automated generation fell back to
      // the concierge queue, for the admin view.
      await sql`ALTER TABLE renders ADD COLUMN IF NOT EXISTS result_data text`;
      await sql`ALTER TABLE renders ADD COLUMN IF NOT EXISTS provider_error text`;
      // gen_step is the generation checkpoint trail: the renders route
      // writes 'started' before calling the provider, then
      // 'proof_ready', 'provider_failed', or 'threw'. A row stuck at
      // 'started' means execution died inside the provider call; a
      // row with no gen_step means the generation block never ran.
      await sql`ALTER TABLE renders ADD COLUMN IF NOT EXISTS gen_step text`;
      // Render caps (lib/renderCaps.js): source_ip records the
      // connection a render request came from, so the free preview
      // caps can count per connection as a backstop to the per
      // email cap. admin_rerolls counts the extra proofs the
      // workshop grants by hand past the resident tier limits; the
      // renders PATCH route caps it per render row.
      await sql`ALTER TABLE renders ADD COLUMN IF NOT EXISTS source_ip text`;
      await sql`ALTER TABLE renders ADD COLUMN IF NOT EXISTS admin_rerolls int NOT NULL DEFAULT 0`;
      // Block holds: when 3 or more real claims land on one block, a
      // resident on that block can hold its open plots for their
      // crew for 14 days. Only the invite token claims a held plot.
      // A hold is active while released_at is null and expires_at is
      // in the future; expiry is read lazily, no job sweeps the
      // table. The token and the lead email are secrets of the crew:
      // the public holds list never returns them.
      await sql`
        CREATE TABLE IF NOT EXISTS holds (
          id serial PRIMARY KEY,
          block_id text NOT NULL,
          lead_email text NOT NULL,
          crew_name text NOT NULL,
          token text UNIQUE NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          expires_at timestamptz NOT NULL,
          released_at timestamptz
        )
      `;
      // Gifts: a plot bought by a giver for someone else, $5 flat
      // for plots at $5 and under, the plot's own price above that.
      // The gift waits in status 'bought' behind its reveal token;
      // the recipient claims the plot under their own email at the
      // gift's stored price tier, and the gift flips to 'claimed'
      // in the same request, pointing at the claim it became. One
      // unclaimed
      // gift per plot: while a gift waits, the plot is spoken for.
      // The giver's email stays server side, like every email in
      // the register; the public list returns plot ids and statuses
      // only, and the reveal page shows the giver's chosen name.
      await sql`
        CREATE TABLE IF NOT EXISTS gifts (
          id serial PRIMARY KEY,
          plot_id text NOT NULL,
          giver_email text NOT NULL,
          giver_name text,
          token text UNIQUE NOT NULL,
          status text NOT NULL DEFAULT 'bought',
          price int,
          created_at timestamptz NOT NULL DEFAULT now(),
          claimed_at timestamptz,
          claim_id int
        )
      `;
      // The price the giver paid for this gift, stored at creation:
      // the flat $5 gift price for plots at $5 and under, the plot's
      // own price above that. The recipient's claim takes its tier
      // from this stored price. Rows from before the column existed
      // carry no price and derive the flat $5 they were made under.
      await sql`ALTER TABLE gifts ADD COLUMN IF NOT EXISTS price int`;
      // A claim that arrived as a gift carries the giver's name, so
      // the deed and the resident card can say who it was from.
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS gift_giver_name text`;
      // The founding giveaway (lib/giveaway.js): the first 100
      // claims from December 7, 2026 are free. A giveaway claim is
      // marked with the giveaway flag, beside a tier_price that
      // stays truthful about the home's price, and takes the next
      // slot number as it lands. The partial unique index on the
      // slot is the cap's teeth: two claims racing for the last
      // home both reach for the same slot, and only one can have
      // it, so the register can never hold a 101st giveaway claim.
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS giveaway boolean NOT NULL DEFAULT false`;
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS giveaway_slot int`;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS claims_giveaway_slot_idx
        ON claims (giveaway_slot)
        WHERE giveaway
      `;
      // Stitches: the guestbook, reimagined. A stitch is a short
      // note (140 letters at most) left on a plot, shown as a felt
      // patch on a line in the plot scene. The author's email is
      // identity only: it gates the rate limits and never appears
      // in any public shape. A resident signing from their own
      // claim carries their plot id and hometown; a guest carries
      // neither guarantee, just the name they signed with. Hidden
      // is the plot resident's moderation switch; pinned is their
      // one featured stitch per plot.
      await sql`
        CREATE TABLE IF NOT EXISTS guestbook_notes (
          id serial PRIMARY KEY,
          plot_id text NOT NULL,
          author_name text NOT NULL,
          author_email text NOT NULL,
          author_plot_id text,
          author_hometown text,
          body text NOT NULL,
          hidden boolean NOT NULL DEFAULT false,
          pinned boolean NOT NULL DEFAULT false,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS guestbook_notes_plot_idx ON guestbook_notes (plot_id)`;
      await sql`CREATE INDEX IF NOT EXISTS guestbook_notes_email_idx ON guestbook_notes (author_email, created_at)`;
      // Per plot settings. One row per plot that has ever changed a
      // setting; no row means every default. Today the only setting
      // is the guestbook door: open takes new stitches, closed
      // shows the closed line instead of the form.
      await sql`
        CREATE TABLE IF NOT EXISTS plot_settings (
          plot_id text PRIMARY KEY,
          guestbook_open boolean NOT NULL DEFAULT true
        )
      `;
      // House picks (lib/houseVariant.js): the resident's own
      // colors for their house, roof, door, and garden, stored
      // as option keys in one jsonb column. No row, or a row
      // with no picks, means the house wears its dealt variant
      // whole. Picks are per plot like every setting here, and
      // public by design: the house wears them in the scene and
      // on the share card for every visitor to see.
      await sql`ALTER TABLE plot_settings ADD COLUMN IF NOT EXISTS house_picks jsonb`;
      // Handles: a resident's name on the door (lib/handles.js).
      // One handle per resident, keyed to the claim email like
      // every identity in the register; the handle itself is
      // unique across the village, first come first served. When
      // a resident changes their handle, the old spelling moves
      // to handle_aliases and keeps pointing at them, so a shared
      // link never breaks; an alias stays taken for everyone
      // else. The email stays server side, as everywhere: public
      // shapes carry the handle, never the email behind it.
      await sql`
        CREATE TABLE IF NOT EXISTS handles (
          email text PRIMARY KEY,
          handle text UNIQUE NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS handle_aliases (
          alias text PRIMARY KEY,
          email text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      // Waves: a one tap, wordless hello on a home (lib/waves.js).
      // One wave per identity per home per rolling 24 hours; the
      // identity is the waver's email when they give one, else
      // their source connection, and both stay server side like
      // every identity in the register. The handle is a snapshot
      // of the name on the waver's door at wave time, public by
      // design, so the home can say who waved.
      await sql`
        CREATE TABLE IF NOT EXISTS waves (
          id serial PRIMARY KEY,
          plot_id text NOT NULL,
          waver_email text,
          waver_handle text,
          source_ip text,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS waves_plot_idx ON waves (plot_id, created_at)`;
      await sql`CREATE INDEX IF NOT EXISTS waves_email_idx ON waves (waver_email, plot_id, created_at)`;
      await sql`CREATE INDEX IF NOT EXISTS waves_ip_idx ON waves (source_ip, plot_id, created_at)`;
      // Page views: the hit counter on a home page
      // (lib/pageViews.js). One row per counted visit, and
      // the displayed count is the row count. The visitor's
      // address is kept only as a one way hash, never raw,
      // so the counter can window a visitor's visits inside
      // the hour without holding anyone's address.
      await sql`
        CREATE TABLE IF NOT EXISTS page_views (
          id serial PRIMARY KEY,
          plot_id text NOT NULL,
          ip_hash text,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS page_views_plot_idx ON page_views (plot_id, created_at)`;
      await sql`CREATE INDEX IF NOT EXISTS page_views_hash_idx ON page_views (plot_id, ip_hash, created_at)`;
      // The outbox (lib/mail.js): every letter Feltville tries to
      // send leaves a row here, sent or not, so a quiet failure is
      // a fact in the register and not a rumour. The status says
      // how it went: sent, failed, skipped_no_key (no Resend key
      // in this environment), or skipped_no_db (no register to
      // log against; that one lives only in the server console,
      // since there is no table to write it to). Recipients are
      // claim emails: server side, like every email in Feltville.
      await sql`
        CREATE TABLE IF NOT EXISTS mail_log (
          id serial PRIMARY KEY,
          kind text NOT NULL,
          recipient text NOT NULL,
          subject text,
          provider_id text,
          status text NOT NULL,
          error text,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS mail_log_created_idx ON mail_log (created_at)`;
      // Digest runs: the weekly roundup's watermark. Each run
      // reads the news since the last run's window_end (the
      // first run looks back seven days) and records its own
      // window when it finishes, so no stitch or wave is mailed
      // twice and none is skipped over.
      await sql`
        CREATE TABLE IF NOT EXISTS digest_runs (
          id serial PRIMARY KEY,
          window_start timestamptz NOT NULL,
          window_end timestamptz NOT NULL,
          owners_mailed int NOT NULL DEFAULT 0,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      // Consents (lib/consents.js): the one place the village
      // records what a resident said yes or no to. The claim
      // email is identity, never consent, so the Gazette (the
      // village paper) is asked for, in the welcome letter, and
      // the answer lands here. One row per resident per kind:
      // status moves asked, then opted_in or opted_out, and an
      // opt-out is never reset by a later letter. The token is
      // the credential on the one tap links in the letters,
      // the same trust pattern as the gift reveal tokens: no
      // login, no form, the link itself is the key. An opted_out
      // row also stops the weekly roundup, which is service
      // mail about a resident's own home and so goes to owners
      // with no row at all, always carrying its way out.
      await sql`
        CREATE TABLE IF NOT EXISTS consents (
          id serial PRIMARY KEY,
          email text NOT NULL,
          kind text NOT NULL DEFAULT 'gazette',
          status text NOT NULL DEFAULT 'asked',
          token text UNIQUE NOT NULL,
          source text,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS consents_email_kind_idx ON consents (email, kind)`;
      await sql`CREATE INDEX IF NOT EXISTS consents_status_idx ON consents (kind, status)`;
      // The doorbell list's sent marker: kind 'giveaway_alert'
      // is a one shot ask (the morning the founding giveaway
      // opens, one email, promised at the builder proof), and
      // this column is what makes it one shot. The send run
      // stamps it as each letter goes out, guarded on the
      // marker still being empty, so no yes is ever mailed
      // twice. It stays empty on every other kind.
      await sql`ALTER TABLE consents ADD COLUMN IF NOT EXISTS alert_sent_at timestamptz`;
      // Payments (lib/payments.js): the Stripe webhook gate.
      // A claim is born with a payment state: 'awaiting' on
      // the paid path, 'not_required' for giveaway claims
      // and gift recipients, and moves to 'paid' only when a
      // completed Stripe payment matches it (buyer email,
      // the amount the pay button charges, a sane window).
      // The links are generic per price and carry no plot
      // id, so matching is all the gate can honestly do;
      // what it cannot settle it records, for a human.
      // Rows from before this column read 'awaiting' by the
      // column default; the matcher still never touches a
      // giveaway or gift row. payment_event_id names the
      // Stripe event that settled the claim, and
      // payment_paid_at carries the payment's own moment.
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'awaiting'`;
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS payment_event_id text`;
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS payment_paid_at timestamptz`;
      // One row per event Stripe delivers, keyed on the
      // event id: a redelivery writes nothing twice, which
      // is what makes matching idempotent. The summary is
      // the payment facts only (email, amount, currency,
      // the event's created moment) plus the match outcome;
      // the payload whole is never stored, and card data is
      // never in these payloads to begin with.
      await sql`
        CREATE TABLE IF NOT EXISTS stripe_events (
          id serial PRIMARY KEY,
          event_id text UNIQUE NOT NULL,
          type text NOT NULL,
          email text,
          amount_cents int,
          currency text,
          event_created timestamptz,
          match_state text NOT NULL DEFAULT 'received',
          matched_claim_id int,
          note text,
          received_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS stripe_events_state_idx ON stripe_events (match_state, received_at)`;
      // Claim caps and the unpaid release (lib/claimCaps.js):
      // source_ip records the connection a claim write came
      // from, so the claims route can throttle writes per
      // connection the way the renders route counts previews.
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS source_ip text`;
      // The resident bio: a short line or two the resident
      // writes about themselves, shown on their home page
      // under their name. Public by design, like the sign;
      // free at every level, because it is identity, not a
      // paid extra. The rules live in lib/settle.js.
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS bio text`;
      // The sign's kind (lib/signKind.js): a sign is a plain
      // message, or it carries a kind, 'ask' (what the
      // resident is looking for in the village) or 'give'
      // (what they offer it). The sign text stays the message
      // column; this column is only the kind, and no kind
      // (null) is a plain message, the way signs have always
      // been. Public by design, like the sign itself; the
      // rules live in lib/settle.js beside the sign's own.
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS sign_kind text`;
      // A gift that waits 7 days unclaimed lets go of its
      // home: released_at is stamped lazily, the way a hold
      // is released, and the gift stops holding the plot.
      // Claimed gifts are never stamped.
      await sql`ALTER TABLE gifts ADD COLUMN IF NOT EXISTS released_at timestamptz`;
      // Uniqueness of a home's claim belongs to live claims
      // only. The table was created with a plain UNIQUE on
      // plot_id, which would keep a released claim's row
      // blocking its home forever; the partial index below
      // takes over that job for every row that has not been
      // released, so a released home can be claimed again
      // while its old row stays in the register.
      await sql`ALTER TABLE claims DROP CONSTRAINT IF EXISTS claims_plot_id_key`;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS claims_plot_id_live_idx
        ON claims (plot_id)
        WHERE payment_status <> 'released'
      `;
      // Crew Shots (lib/crew.js): one group portrait of 2 to 8
      // residents' finished puppets, ordered by one resident
      // for a flat $5. The order carries the same discipline
      // as a render: a status that walks queued, proof_ready,
      // approved, live (reroll_requested on its way back), a
      // rerolls counter (two remakes included), and gen_step
      // checkpoints so a died generation leaves evidence on
      // the row. The members snapshot (names and addresses at
      // order time) is what the picture page captions; the
      // member plot ids are the durable reference. Payment
      // follows the claim vocabulary (awaiting at birth); the
      // Stripe matcher settles claims only, so a crew order's
      // payment state is read by a human in the admin queue.
      await sql`
        CREATE TABLE IF NOT EXISTS crew_orders (
          id serial PRIMARY KEY,
          orderer_email text NOT NULL,
          orderer_plot_id text,
          member_plot_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
          members jsonb NOT NULL DEFAULT '[]'::jsonb,
          status text NOT NULL DEFAULT 'queued',
          rerolls int NOT NULL DEFAULT 0,
          price int NOT NULL DEFAULT 10,
          payment_status text NOT NULL DEFAULT 'awaiting',
          result_data text,
          result_url text,
          provider_error text,
          gen_step text,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS crew_orders_email_idx ON crew_orders (orderer_email, created_at)`;
      await sql`CREATE INDEX IF NOT EXISTS crew_orders_plot_idx ON crew_orders (orderer_plot_id, created_at)`;
      // Block parties (lib/parties.js): when a block fills
      // with real residents (cast never counts), the street
      // throws a party for a week. The party record carries
      // the block, the week, and the portrait's crew order
      // once the workshop makes it. One party per block per
      // season: the sweep's guarded insert rechecks the
      // guard as the row is written, the way the giveaway
      // insert rechecks its count.
      await sql`
        CREATE TABLE IF NOT EXISTS parties (
          id serial PRIMARY KEY,
          block_id text NOT NULL,
          block_name text NOT NULL,
          zone_id text NOT NULL,
          starts_at timestamptz NOT NULL,
          ends_at timestamptz NOT NULL,
          portrait_at timestamptz NOT NULL,
          portrait_order_id int,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS parties_block_idx ON parties (block_id, starts_at DESC)`;
      // One invite row per resident per party: the
      // announcement letter's address and its record in one
      // place. The token is the credential on the letter's
      // one tap opt out link, the same trust pattern as the
      // consent tokens. announced_at is stamped only when
      // the provider confirms the send, so a letter can
      // never go out twice for the same party and resident;
      // opted_out_at records the tap that leaves a resident
      // out of the portrait, and nothing else.
      await sql`
        CREATE TABLE IF NOT EXISTS party_invites (
          id serial PRIMARY KEY,
          party_id int NOT NULL REFERENCES parties(id),
          email text NOT NULL,
          token text UNIQUE NOT NULL,
          announced_at timestamptz,
          opted_out_at timestamptz,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS party_invites_party_email_idx ON party_invites (party_id, email)`;
      await sql`CREATE INDEX IF NOT EXISTS party_invites_party_idx ON party_invites (party_id)`;
      // The party wall: one shared guestbook for the street
      // during the party week. Its own table, not a scope
      // flag on guestbook_notes, because a wall has no
      // single owner: no door, no pin, no hide, just the
      // civility filter and the rate rules the stitches
      // run on (lib/guestbook.js pure rules, reused). The
      // author's email is identity only, never public.
      await sql`
        CREATE TABLE IF NOT EXISTS party_wall_notes (
          id serial PRIMARY KEY,
          party_id int NOT NULL REFERENCES parties(id),
          block_id text NOT NULL,
          author_name text NOT NULL,
          author_email text NOT NULL,
          author_plot_id text,
          author_hometown text,
          body text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS party_wall_notes_party_idx ON party_wall_notes (party_id, created_at)`;
      await sql`CREATE INDEX IF NOT EXISTS party_wall_notes_email_idx ON party_wall_notes (author_email, created_at)`;
      // Second homes (lib/mainHome.js): one person can hold
      // more than one home, and exactly one of them is their
      // main home, the one their puppet and handle live at.
      // is_main is that flag. The first live claim is written
      // flagged; the owner's switch moves it in one statement;
      // the partial unique index is the register's backstop,
      // so one email can never carry two flagged mains. Rows
      // from before the column read unflagged, and the rule
      // falls back to the earliest live claim for them.
      // Your own house (lib/houseRender.js): a resident at the
      // $5 level can have a house they love felted by the
      // workshop, the puppet pipeline pointed at a house. The
      // table mirrors renders: the photo the resident sent
      // (server side only, like the puppet photos), the felted
      // result, a status that walks queued, proof_ready,
      // approved, live (reroll_requested on its way back), an
      // attempts counter that climbs only when a proof is
      // actually made (three proofs per plot, the cap's
      // count), provider_error and gen_step checkpoints so a
      // died generation leaves evidence on the row, and
      // source_ip for the per connection farming backstop.
      // At most one row per plot stands live; approving a new
      // proof retires the old live row to approved.
      await sql`
        CREATE TABLE IF NOT EXISTS house_renders (
          id serial PRIMARY KEY,
          plot_id text NOT NULL,
          email text NOT NULL,
          photo_data text,
          result_data text,
          status text NOT NULL DEFAULT 'queued',
          attempts int NOT NULL DEFAULT 0,
          provider_error text,
          gen_step text,
          source_ip text,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS house_renders_plot_idx ON house_renders (plot_id, created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS house_renders_email_idx ON house_renders (email, created_at)`;
      await sql`CREATE INDEX IF NOT EXISTS house_renders_ip_idx ON house_renders (source_ip, created_at)`;
      await sql`ALTER TABLE claims ADD COLUMN IF NOT EXISTS is_main boolean NOT NULL DEFAULT false`;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS claims_one_main_idx
        ON claims (lower(email))
        WHERE is_main
      `;
      // Founding stakes (lib/founding.js): the flag a person
      // plants in a town that does not exist yet. One row per
      // email (the email is the key, so a replant updates the
      // row it already holds), one free line naming the town
      // they want, and the connection the write came from, for
      // the per connection throttle. The promise on a stake
      // is first word when founding opens, and nothing else:
      // no price, no date, no dibs. The register is separate
      // from consents on purpose, and private by design: the
      // emails and the ideas are planning data, and the only
      // public read the table ever serves is its count.
      await sql`
        CREATE TABLE IF NOT EXISTS founding_stakes (
          email text PRIMARY KEY,
          town_idea text,
          source_ip text,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS founding_stakes_ip_idx ON founding_stakes (source_ip, updated_at)`;
      return true;
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}
