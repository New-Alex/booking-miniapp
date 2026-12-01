# Northline Studio booking demo

Northline Studio is a fictional hair and grooming studio. The demo presents four services, a calendar with available times, a booking request form and a customer status page. The owner view can confirm, decline or reschedule the same requests. Choose English, Russian or German from the header. The choice stays in this browser, including after a reload. All languages use the same appointments, USD prices and New York time.

## Run locally

Serve this folder over HTTP, then open the local URL. Opening `index.html` directly does not load JavaScript modules in most browsers.

```sh
python -m http.server 8000
```

Open [the demo](http://localhost:8000) and use fictional contact details. Both views use the same browser storage. Try booking a service, switching to **Owner view**, changing the request and opening **My bookings**. Data persists in the same browser profile and origin. Different users or devices do not share requests. Anyone opening the demo can switch views, so it is unsuitable for real customer details.

Working hours, the lunch break, time zone, service durations, prices and booking horizon are in `booking.mjs`. The demo uses New York time and one appointment resource. Pending and confirmed requests reserve the full duration. Declined requests release it. A reschedule reserves a new time and confirms the appointment.

## Tests

```sh
node --test tests/booking.test.mjs
```

Node 24 was used for development. No package installation or build step is required. The only external runtime script is Telegram’s official `telegram-web-app.js` bridge, served at the URL in its documentation without an immutable release number. It applies Telegram theme values and enables native Continue, Request booking and Back controls. The booking flow also works without the bridge.

For browser acceptance, make Playwright 1.62.1 available to Node and install Google Chrome. Run `node tests/browser.mjs`. Set `PLAYWRIGHT_MODULE` to the absolute path of an existing Playwright package if it is installed outside the project. The test starts its own loopback server, captures screenshots at 390 px and 1280 px in `evidence/`, and exercises the Telegram controls with a simulated bridge. A live Telegram check still requires a deployed app and a BotFather configuration.

## Publish and open in Telegram

1. After repository and deployment approval, publish the contents of this folder as the root of a GitHub Pages site. A standalone Pages repository can use its root as the source. In a larger repository, use a Pages workflow that publishes only this folder. Use the final public HTTPS URL with a trailing slash.
2. In Telegram, open [BotFather](https://t.me/BotFather) and use `/newbot` to create a bot. Keep its token private. This static demo does not require the token in any file or GitHub setting.
3. To add the app to the bot menu, use `/setmenubutton` in BotFather or select the bot under **My Bots → Bot Settings → Menu Button**. Enter **Book an appointment** and the Pages URL.
4. To open it directly from a channel or message, configure the bot’s **Main Mini App** with the same URL and share `https://t.me/<bot_username>?startapp`. For a named Mini App, use `/newapp` and share the app link returned by BotFather.
5. Open the app in a Telegram client and in a regular browser. Check that navigation works and that the app matches the Telegram theme. See the [official Mini Apps guide](https://core.telegram.org/bots/webapps).

## Production scope

A commissioned version can add authenticated owner access, shared booking storage with server-side conflict checks, bot notifications, reminders and Google Calendar or Sheets integration. The demo has no checkout or payment integration.

## AD Build Log

Follow [AD Build Log on Telegram](https://t.me/domnichev_build) for project updates on software development, automation and analytics. Share what you are building or suggest an improvement in the channel comments.
