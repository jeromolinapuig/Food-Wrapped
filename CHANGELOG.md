# Changelog

## Unreleased

## 1.19.3

- Added “Log it too” to other users’ restaurant burger posts. Open the creation wizard with the original restaurant, burger, price and currency, date and time, and available visit details prefilled and editable. Add your own photo, rating and notes; review and publish a separate entry under your account. Existing drafts and post-access checks are respected.

## 1.19.2

- Replace the restaurant search field with an animated photo-based selector whenever nearby venues are available. Show three results initially, expand the remaining venues without nested scrolling, transform a confirmed venue into a compact summary, and restore or change the selection with smooth transitions. Keep manual search, optional location, validation and the map accessible in create and edit flows; respect reduced motion.

## 1.19.1

- Request optional photo metadata access on Android only when selecting an on-site restaurant photo, remember the choice per account on the device, and provide an original-file selector on Android web and app. Users can change photo location suggestions in Settings; denied access leaves manual venue selection available.

- Keep the full-width delivery option visible for all burger origins when creating or editing a post, enabled only for restaurant burgers.

## 1.19.0

- Show the Home year selector immediately from 2027 onward, without waiting for historical entries; older years remain unavailable until their availability is verified.

- Simplified optional restaurant location to a compact expandable card with a selected venue summary and a map shortcut integrated into the restaurant search field. Manual details and GPS guidance stay available on demand. Report and block actions now live in a single profile options menu, preserving the existing confirmation dialogs and feedback.

- Mark restaurant burgers as delivery orders in the first step, retaining the existing large restaurant/homemade choices. Older entries retain unknown delivery status until edited.
- Optional restaurant city, country and specific venue; find real places from an independently imported Overture Maps catalog alongside existing restaurants without changing burger rankings.
- Search imported restaurant venues across Spain (plus the existing Tokyo catalog). For non-delivery restaurant entries, read GPS from the original photo and look up a rounded geographic area before a restaurant name is entered; rank nearby venues on the device and prefill an editable estimated city/country when nearby catalog records agree. Require confirmation for a specific venue, explain missing GPS and allow dismissing the suggestions. Location fields persist in drafts and can be edited; raw photo GPS is never stored in entry data. New photo uploads continue to be re-encoded.
- Prioritize Overture burger and fast-food venues in GPS and catalog suggestions, keeping the existing radius, exact name matches, city preferences and all other restaurant categories searchable.
- Added an optional, lazy-loaded restaurant map powered by MapLibre and OpenFreeMap. Select a physical venue from the catalog, search by city or name, and confirm the selection without changing the existing restaurant/homemade steps. Burger and fast-food markers are prioritized; the map starts from an approximate photo area or selected locality, and manual search remains available if the map cannot load.
- Polished the map search placeholder and added optional foreground device location to center on nearby restaurants, with a manual recenter control and manual search fallback. Use approximate location on Android and round coordinates locally; no background tracking or device GPS storage. Preserve a confirmed venue when reopening an existing selection.
- Prepared visit data for a future Burger Passport without adding a passport screen or required location step. Privacy information now describes optional venue data and on-device GPS processing in all seven languages.

## 1.18.9

- Restored ordinary vertical touch scrolling on internal mobile pages while retaining viewport-level overscroll and pull-to-refresh suppression, sticky headers, and floating navigation.

- Google Play updates include version-specific, localized release notes in all seven supported languages. CI validates completeness and length before uploading the AAB and release notes together.

## 1.18.8

- The floating mobile navigation now slides a shared active-tab capsule smoothly between sections with a subtle elastic effect, including route changes outside the navigation bar. Reduced-motion preferences and the desktop sidebar are respected.

## 1.18.7

- Restore own-profile follower and following counts from account-scoped cache immediately, then refresh in the background without replacing known counts with zero on errors. Native snapshots survive app restarts.
- Redesigned mobile bottom navigation as a floating rounded capsule with themed surfaces, a distinct active item and safe-area spacing; desktop navigation and existing destinations are unchanged.
- Suppress mobile scroll-boundary bounce and pull-to-refresh effects, including native WebView overscroll, while retaining ordinary scrolling.

## 1.18.6

- Enabled seasonal Annual Wrapped on Android through the release environment configuration, matching the web experience.

## 1.18.5

- Detailed, recipient-localized Android activity push notifications match Web Push.
- Admin campaigns support custom titles and messages in selected languages, per-language device previews, and a choice between fallback text and language-only delivery.

- The notification bell waits for a verified unread state instead of flashing a stale cached badge on startup or return from the background; cached history still renders immediately.
- Mentions and replies remain visible if profile or group details cannot be loaded. The native inbox refreshes on resume and foreground push arrival, and the badge only counts notifications displayed by the inbox.

## 1.18.4

- Native notification inbox cache, synchronized read state with offline retry, unread indicators and localized dates.
- Mention users with autocomplete and reply directly to comments; in-app and push notifications open the linked comment. Dedicated notification preference and server-side visibility, block and duplicate checks.

## 1.18.3

- Android asks for notification permission using the system dialog after sign-in, once per installation when eligible. When system permission is already granted but this account is not registered, the existing in-app opt-in dialog is used; dismissing or disabling notifications respects that account’s choice. Existing Web Push behavior is unchanged.
- Notification settings show the last verified Android device state immediately, or a loading state while checking. Device status is checked independently of preference loading and token renewal, and failed checks show a retry instead of falsely reporting inactive notifications.

## 1.18.2

- Switching between light and dark themes reveals the new colors in a wave from the profile button, with a rotating sun and moon and a pink pulse. Reduced-motion settings apply the theme instantly.
- The installed Android and iOS apps request portrait orientation instead of rotating into landscape.

## 1.18.1

- Replaced the mobile browser's blue tap highlight with shape-aware feedback for navigation, buttons, avatars, cards, and Wrapped stories. Mouse hover, keyboard focus, and reduced-motion preferences have dedicated styles.

## 1.18.0

- Automated Android releases on versioned merges to main: run tests, sign the AAB and optionally submit to the configured Play track; unchanged versions and version tags do not trigger duplicate automatic uploads.
- Enabled native Google sign-in on Android using the system browser and PKCE callback handling, validated in a signed Android preview build.
- Enabled opt-in Android push notifications using Firebase Cloud Messaging, shared notification preferences and per-device campaign delivery after device validation. Existing Web Push remains available.
- Prepared iOS notification registration hooks for future APNs configuration.

## 1.17.0

- Added public privacy, terms, community safety and account deletion pages in every supported language, with explicit versioned community consent and links in settings.
- Added post, profile and comment reporting with localized reason selection, confirmation and feedback, plus administrator review and content-removal workflows.
- Added reversible user blocking, a dedicated blocked-users settings page and consistent confirmation and feedback. Updated native media caching to respect account boundaries.
- Added account deletion requests in settings and tools for administrators to process verified requests.
- Improved Android release tooling and synchronized Android and iOS version metadata for internal testing.

## 1.16.3

- Added signed Android App Bundle builds for Google Play, with version consistency checks, automated tests and release artifacts. Version tags can trigger Google Play uploads once publishing is explicitly enabled and production credentials are configured. Debug APKs and web deployments remain independent.

## 1.16.2

- Native Android/iOS builds retain the signed-in user's profile and annual statistics locally while refreshing them from Supabase. Previously viewed avatars and eligible burger thumbnails use an on-device cache (100 MiB, oldest unused images removed first); missing files fall back to their remote source. Signing out or changing accounts discards the previous account's cache. Web behavior is unchanged.

## 1.16.1

- Fixed sharing Wrapped summaries and post images on native Android and iOS by handing temporary PNGs to the system share sheet. Native post links no longer depend on browser clipboard access; sharing failures are shown and cancellation leaves the app unchanged.

## 1.16.0

- Added native Android and iOS projects using Capacitor, with the shared React build, branded launch assets and Android system back navigation. The initial debug build supports email sign-in; mobile Google sign-in is gated until its Supabase callbacks are configured, and native push is marked unavailable while preserving the web push flow. Shared post links use the public website in native builds.

## 1.15.7

- Apply the saved theme before first paint and show the Burger Wrapped logo during startup. Keep localized landing content available without JavaScript.
- Load secondary routes on demand to reduce initial JavaScript.

## 1.15.6

- Annual Wrapped is available from December 15 through January 31. January keeps the previous year's entries, story titles and shared summary.
- Profile saves retain language and currency when retrying without burger preference columns, avoiding a false unsaved-changes prompt. Saving preferences alone skips the auth metadata update and session refresh.

## 1.15.5

- Removed the redundant story summary label from the final Wrapped screen and shared PNG.

## 1.15.4

- Wrapped summaries are always shared as 1080 × 1920 portrait PNGs for Instagram Stories. Photos retain their crop, the decorative year reads from bottom to top against the collage frame, and the large shadow behind the frame has been removed.
- Annual Wrapped unlocks after five burger entries in the current year. Until then, Wrapped shows how many burgers the user has recorded toward the minimum.
- Aligned the bars in Wrapped's burger type breakdown, including when the counts have different numbers of digits.
- The Wrapped summary footer now displays burger-wrapped.es in the preview and shared PNG.
- The final Wrapped screen lets users choose which statistics and ranking to include in the preview and shared PNG. Both editor actions fit without horizontal scrolling on narrow screens.

## 1.15.3

- Other users' profiles now convert each post's price to your selected currency before calculating total spending.

## 1.15.2

- Other users' profiles now show their stats before the burger collection and omit the standalone posts feed in the regular profile view.
- The burger collection opens on Posts, the renamed Diary tab, in your own profile and other users' profiles.

## 1.15.1

- Photo crops now match the visible selection on portrait, landscape and square images, including extra photos.

## 1.15.0

- Added Annual Wrapped Stories with animated highlights and a final annual summary that fit the visible screen without scrolling. Set `VITE_ANNUAL_WRAPPED_ENABLED=true` to enable the story route and its shortcut under More, and replace the Home calendar card with a Wrapped button.
- Wrapped shows the restaurant under each ranked burger and lets users share the final overview as a PNG or download it.

## 1.14.0

- Posts can include up to three extra photos for sides, drinks or other details. The photo picker shows a loader and prevents duplicate selections while preparing a photo. Crop or skip each photo individually when adding a batch. Extra photos start loading as the post approaches the viewport. Swipe or use the arrows to browse photos in the feed and post detail. After inactivity, the arrows shrink and the photo count fades while the dots stay visible.

## 1.13.3

- Added continuous integration for pull requests and `main`, using Node.js 22 to install from the lockfile, run the non-watch test suite and block the build on failures without storing runtime credentials.
- Reduced the active homemade and restaurant-origin artwork from 3,235,342 bytes to 23,976 bytes by serving transparent 96 px variants sized for their UI usage, a 3,211,366-byte reduction.
- Corrected the technical documentation for burger detail routes, reproducible installation, one-shot tests and the multilingual landing generation performed during builds.

## 1.13.2

- Burger search finds burgers by their own name or their restaurant's name, tolerating accents, apostrophes and spacing while preserving Japanese and Thai text, sorting and detail navigation.
- Burger detail post lists highlight the viewer's own publications with a pink outline, soft background and translated Your post label, including accessible private posts while preserving their privacy badge.
- Replaced loading, searching and busy-action text throughout the app with the existing rotating loader, shared across pages, modals, buttons and overlays with translated screen-reader labels, theme-aware colours and reduced-motion support.
- Search remembers the selected Users, Restaurants or Burgers category during the browser session, restoring it when returning from a detail page while respecting explicit category links.
- Connected burger details to the private Burgers to try list: save from an accessible post, show pending/tried/own-post states, confirm removal, recover from errors, and prevent duplicate saves or stale state after changing viewer or burger. Guests can view accessible details and sign in to save; saving never creates a post.
- Added wishlist links to burger details and a return path to the private list, preserving photos and existing wishlist actions. Save and View my list now sit together below the burger summary with distinct filled and outlined buttons in both themes. Catalogue, collection and detail load errors now offer an in-place retry that preserves search and sorting and reapplies privacy checks.
- Burger catalogue, collection and detail covers now select the most-liked available public photo, breaking ties by newest post and then post ID. Results wait for all posts and likes, with retryable failures and protection against stale viewer or burger responses; detail wishlist buttons stay hidden during loading and new saves use the featured photo.
- Rating distributions show exact scores, including half stars, on a horizontal numeric axis with vertical columns. A labelled dashed vertical line marks the unrounded average at its precise position between scores; bars and marker share the same scale, with scrolling for crowded mobile labels and the existing privacy exclusions. Compact title and legend spacing removes excess blank space above the chart while keeping bar counts visible.

## 1.13.1

- Fixed the application startup failure and preserved the language selected by localized landing URLs, including when loading saved profile preferences.
- Translated the burger catalogue and details in all seven languages, restored access to owners' private burger posts, and marked private posts and private-profile posts with a lock. Other viewers see anonymous placeholders without photos, ratings or post links; hidden content is excluded from covers and featured photos.

## 1.13.0

- Added prerendered multilingual public landing pages for Spanish, English, French, German, Italian, Thai and Japanese with canonical URLs, hreflang, localized social metadata and sitemap entries.
- Updated the build to generate locale-specific SEO pages without changing authenticated application routes.

- Replaced numbered burger catalogue pages with infinite scroll, automatically revealing the next 24 results while preserving search and sorting.

- Paginated the community burger catalogue into 24 burgers per page, with previous/next navigation, search and sort resets, and the popularity rating tie-break retained.

- Positioned the sticky search toolbar below the existing page header at all viewport sizes, measuring header height for desktop scrolling.

- Kept all three search category chips permanently visible in a sticky search header, compacting chips on downward scroll and expanding them on upward scroll.

- Reworked Search into a single field with focus-activated horizontally scrolling user, restaurant and burger filters; unified the category query and tie-broke equally reviewed burgers by highest average rating.

- Added personal and public burger collections, community burger discovery, and burger detail pages with independent post ratings, rating distributions, and most-liked photo.

## 1.12.1

- Fixed the annual Dashboard total so each entry is converted from its stored currency to the viewer's selected currency before all prices are summed.
- Added regression coverage for annual totals containing prices in both EUR and JPY.

## 1.12.0

- Made the annual Dashboard summary use the current year, show year navigation only when the user has entries from earlier years (starting in 2026), and keep each year's cache and loading states separate.
- Made interactive statistic cards work with mouse and keyboard while keeping noninteractive cards out of the tab order and preserving spacing in profile grids.
- Translated Dashboard controls, invitation errors, the entry deletion dialog and related public profile labels across all seven supported languages.
- Optimized the three burger type icons for their display size, reducing their combined weight from 4,680,221 to 17,464 bytes.

## 1.11.4

- Fixed the new restaurant review modal so long suggestion lists scroll while its actions remain visible.

## 1.11.3

- Added a consistent theme-aware scrollbar across the page canvas, modals, menus and other scrollable app surfaces.
- Made post-card interactions visually explicit with a restaurant affordance, a photo expansion control, clearer focus states and dedicated comment deletion buttons.
- Changed the Burger Calendar back action to return to the More tools page.
- Removed the temporary New badge from the Burgers to try card on the More page.
- Reordered the More page Social section to show Ranking before Groups.

## 1.11.2

- Fixed saving an edited post so the editor closes directly without briefly reopening the add-post flow.

## 1.11.1

- Restored post editing as a single-form modal while keeping the five-step creation flow unchanged.
- Fixed new-post photo selection so the date and time are always refreshed from available image metadata, including embedded EXIF/TIFF data in HEIC photos, even if the field was edited beforehand.
- Changed the own profile followers and following modals to use lists preloaded when entering the profile, avoiding a fresh fetch on each tap.
- Fixed the profile followers and following lists so they ignore stale reloads and no longer fall back to zero when follow relationships are already loaded.

## 1.11.0

- Fixed mobile photo cropping by converting HEIC and HEIF files to JPEG on demand before opening the cropper, with a recoverable error when an image cannot be decoded.
- Moved the date and time field into the optional photo step, where it is now validated before continuing while remaining visible in the final summary.
- Added database-backed burger drafts with an explicit save prompt on exit, automatic persistence after the photo step, recovery on the next creation, and cleanup when publishing or discarding.

## 1.10.0

- Redesigned the burger entry form as a five-step wizard with adaptive restaurant and homemade flows for creating and editing posts.
- Improved optional photo handling with a fully clickable upload area, camera and gallery actions, plus automatic dates from image metadata, falling back to the current date.
- Added unsaved-progress protection when closing the burger wizard and confirmation before discarding incompatible data after changing the burger type.
- Fixed the transition to the final review step so the post waits for an explicit publish action instead of submitting automatically.
- Refined the mobile wizard layout with precisely centered rating stars, unobstructed floating input labels, and complete scrolling through the final review above the fixed action bar.

## 1.9.1

- Fixed the profile followers and following lists so opening them loads the users once instead of showing zero while reloading indefinitely.

## 1.9.0

- Redesigned the More navigation as a dedicated discovery page for BurgerWrapped tools, including personal activity and social sections.
- Improved feature discoverability with contextual shortcuts and support for highlighting newly added tools, while removing the duplicated My Top Burgers shortcut from Home.

## 1.8.7

- Added a continuously rotating cyan, pink and violet border beam with a progressively fading inner glow to the compact 2026 summary card on mobile, with theme and reduced-motion support.

## 1.8.6

- Refined the profile into a full-page personal view with a larger identity area, follower and following lists, burger preferences, and direct access to saved posts and burgers to try.
- Changed the profile settings action to an edit-style control and restored the restaurant add-post button to the centered mobile position while preserving its desktop placement.

## 1.8.5

- Redesigned the authenticated profile route as a dedicated user profile with identity, biography, burger preferences, email, and visibility details, without activity statistics or posts.
- Added a separate profile settings route for editing account information, privacy, language, currency, avatar, and burger preferences, including unsaved-change protection when returning to the profile.
- Changed incomplete-profile reminders to open the new profile settings route directly.
- Fixed the add-post button in restaurant views so it remains fixed above the bottom navigation on mobile and in the lower-right corner on desktop, matching the dashboard behavior.

## 1.8.4

- Fixed Web Push permission activation in Safari by starting the push subscription directly from the user's tap instead of requesting notification permission separately.
- Improved the Spanish recovery guidance for notification permissions previously blocked on iPhone or iPad.

## 1.8.3

- Fixed new restaurant confirmation so saving resumes automatically without losing the burger name or requiring the user to submit the post again.
- Changed the new restaurant review modal to feature the closest existing restaurant as the primary selectable card while keeping the entered name as the create-new alternative.

## 1.8.2

- Fixed Web Push activation on iPhone and iPad by starting the subscription directly from the user action and showing the iOS 16.4 requirement when the platform APIs are unavailable.

## 1.8.1

- Added an immediate-send option for admin Web Push campaigns, with explicit confirmation, delivery tracking and scheduled retry support.
- Added a separate user preference for enabling or disabling administrative app announcements.

## 1.8.0

- Added admin-created Web Push campaigns with device-local scheduling, future campaign editing and cancellation, delivery tracking, and single-device previews.

## 1.7.0

- Added opt-in Web Push notifications for likes, comments, follows and group invitations, including iOS Home Screen guidance, per-device subscriptions and user preferences.
- Added a persistent Supabase notification inbox with database triggers, RLS policies, Realtime updates and an Edge Function delivery pipeline.

## 1.6.1

- Changed feed post sharing to appear as a footer action with separate link and photo sharing options.
- Changed link sharing to copy the post URL before opening the native share dialog.

## 1.6.0

- Added a unified search page for users and restaurants.
- Changed the bottom navigation to replace Groups with Search and move Groups into the More menu.
- Changed the legacy restaurants route to redirect into the unified search page.
- Fixed unified search page translations across supported languages.

## 1.5.1

- Fixed the Burger Calendar week layout so weeks start on Monday.
- Changed Burger Calendar post days to use color intensity instead of visible count badges.
- Changed public user profiles to show all months by default.

## 1.5.0

- Added Burger Calendar page to visualize burger entries by month, including monthly stats and day-level entry details.
- Added a Burger Calendar access card to the dashboard.
- Improved mobile dashboard layout with a collapsible annual summary.
- Changed the expanded mobile annual summary to hide the compact card and show a separate collapse action.
- Added a bouncy animation to the mobile annual summary expand and collapse states.

## 1.4.1

- Added a feature announcement modal for the Burgers to try feed workflow.
- Changed the feature announcement dismissal to persist per user in Supabase.
- Fixed Thai translations in My Top Burgers and the feed title.

## 1.4.0

- Added "Burgers para probar", a private list for restaurant burgers discovered from other users' posts.
- Added feed actions to save burgers as pending or mark them as privately tried without creating public posts.
- Added private tried burger ratings with the selected post photo, including editing and deletion.
- Added private tried burgers to restaurant views and My Top Burgers without affecting post statistics.
- Kept feed burger actions hidden when the viewer already has a post for the same burger.
- Removed burgers from "Burgers para probar" automatically when the user saves a post for the same burger.

## 1.3.2

- Added an in-sheet restaurant review step before creating new restaurants from the add entry flow.
- Improved restaurant autocomplete matching so searches with generic words can still find shorter restaurant names.
- Changed the restaurant review confirmation to create and select the restaurant immediately.
- Prevented saving entries with restaurant text that has not been selected or created in the database.
- Loaded saved profile language and currency preferences when starting a session on a new device.
- Added a back button to the My Top Burgers page that returns to the previous route.

## 1.3.1

- Changed the incomplete profile reminder from a home modal to a dismissible profile suggestion anchored to the navigation bar.
- Fixed the profile suggestion layering so it appears above the add post button.
- Changed the profile suggestion border to match the home filter gradient style.

## 1.3.0

- Added a responsive desktop layout with a wider app shell, sidebar navigation, expanded content grids and desktop-friendly fixed actions.
- Refined the desktop header, add button and More menu positioning.
- Added hover feedback for app buttons, including a desktop-only expanding Add button.

## 1.2.0

- Added Japanese language support and Japanese yen currency support.
- Added complete exchange-rate seeding guidance for all supported currencies.

## 1.1.0

- Added burger profile preferences with translated ideal burger summaries and profile personalization progress.
- Added a centered home reminder modal for users with incomplete profile personalization.
- Added the home feed filters to other users' profile feeds.
- Changed the profile save action to a full-width sticky bar above the bottom navigation.
- Added an unsaved profile changes confirmation when leaving through the bottom navigation.
- Added icons to public burger preference chips.
- Fixed feed photo previews so mobile back closes the photo while manual close no longer navigates through browser history.

## 1.0.2

- Fixed app navigation so changing sections resets the page scroll to the top.

## 1.0.1

- Added post-shaped skeletons while feed and user home posts are loading to avoid flashing the empty state.
- Added skeleton placeholders for annual summary stat card icons and values while the home data is loading.
- Changed My Top Burgers to show the highest recorded price instead of the average price.
- Changed My Top Burgers to show "Price" when a burger has only one recorded price.
- Centered the photo viewer close icon.
- Fixed photo viewer layering so images opened from modals appear above the modal.
- Added a posts modal when selecting a burger in My Top Burgers.
- Reworked the README as detailed technical documentation with public-repository security guidance.

## 1.0.0

- Fixed the bottom navigation More menu layering so homepage filters no longer appear above it.
- Fixed the Add button layering so it stays above the bottom navigation.
- Fixed the More menu layering so it appears above the Add button while open.
