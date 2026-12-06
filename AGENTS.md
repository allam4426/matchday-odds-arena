<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Identity documents use private storage and atomic review RPCs; approved-file cleanup runs through a support-authorized server function using finalized owner paths and a removal timestamp, never caller paths or browser status writes — preserves audit history and makes deletion retries safe.
- All money, betting, settlement and admin actions run in SECURITY DEFINER Postgres functions (place_bet, submit_deposit, admin_*); the browser calls them via supabase.rpc and never writes balances or statuses directly — keeps every financial change atomic and server-validated.
- Money is stored as integer minor units; every wallet movement inserts one immutable ledger_entries row with a unique reference — guarantees exactly-once credits/debits.
- Server functions raise errors as "CODE|message"; the UI parses them with parseRpcError.
- Staff roles live only in user_roles (super_admin, finance_admin, sports_trader, support_agent, auditor); finance and trading permissions are checked separately in each function.
- Match rows carry a provenance (sample/manual/provider) shown to customers; never present sample or manual data as a live feed.
- Back-office section visibility per staff role and staff-login categories are defined once in src/lib/staff.ts — UI only; every RPC still re-checks the role server-side.
- Combo odds are reduced by the combo_total_odds DB function (threshold from system_settings.combo_reduce_from); src/lib/betting.ts combinedOdds mirrors it for display — change both together so the slip matches what the server pays.
- Deposit review uses an authenticated server function to call the atomic financial RPC before Storage API cleanup; authorize finance staff and read the receipt path from the finalized deposit, so retries never re-credit wallets or delete arbitrary files.
- Automatic sports refresh is triggered by open pages and claimed in system_settings before calling the provider — prevents concurrent visitors from duplicate syncs while keeping matches and settlement current without admin clicks.
- Support chat AI replies run server-side in src/lib/support-ai.server.ts via @lovable.dev/ai-gateway; the AI ends a reply with [ESCALATE] to hand the thread to a live agent, and falls back to the FAQ text on gateway failure — keeps prompts/keys off the client and handover automatic.
