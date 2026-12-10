# Put it on the internet

This guide shows how to put parts of this lab on the internet. All of it stays on
testnets. Nothing here needs real money.

Read this first: some parts must stay local. The vanish panel is one of them.

## What can go online

| Part of the lab | Online? | Where |
|---|---|---|
| The code and the guides | Yes | GitHub |
| A page about the lab | Yes, static page | GitHub Pages, Vercel or Render |
| The FUN token | Yes, on a testnet | Sepolia |
| The wallet demo | No page to host | It is a terminal program |
| The vanish panel | **No** | Keep it local |

Why the vanish panel stays local:

1. It needs a local chain on `127.0.0.1:8545` with chain id `31337`. A public host
   has no such chain.
2. It is a labelled scam demo. A public copy can be misused.
3. It has one shared password and no user accounts.

Use it on your own computer, or on your phone over Wi-Fi (see
[crypto-lab/README.md](crypto-lab/README.md), section 6.4).

## 1. Put the code on GitHub

The repository is already on GitHub at `animatrixxgamer/crypto`.

Before you push, check for secrets:

```bash
git status --short
git check-ignore -v crypto-lab/.env
```

`git check-ignore` must print a line for `.env`. If it prints nothing, stop and
fix `.gitignore` first.

```bash
git add .
git commit -m "Describe the change"
git push origin main
```

Never commit `.env`, a private key or a seed phrase. A pushed secret is public.
Delete the key and make a new one if that happens.

## 2. Publish a page with GitHub Pages (free)

GitHub Pages serves static files. Static means HTML, CSS and images. It cannot
run Node code, a chain or the panel.

This repo has a ready page in `docs/index.html`.

1. Open the repository on GitHub.
2. Click **Settings**.
3. Click **Pages** in the left menu.
4. Under **Build and deployment** → **Source**, choose **Deploy from a branch**.
5. Choose branch `main` and folder `/docs`.
6. Click **Save**.

Your page then lives at:

```text
https://animatrixxgamer.github.io/crypto/
```

The first publish can take up to 10 minutes. Later pushes to `main` update the
page by themselves. Check the **Actions** tab if nothing shows up.

Limits of the free plan:

- The repository must be public.
- The site can use about 1 GB of space.
- The site can serve about 100 GB a month.
- No server code and no passwords.

Add more pages by adding more files: `docs/about.html` becomes
`https://animatrixxgamer.github.io/crypto/about.html`.

### Another option: Vercel

Vercel hosts static pages too. The free Hobby plan is for personal, non-commercial
use.

1. Open <https://vercel.com> and sign in with GitHub.
2. Click **Add New** → **Project**.
3. Import `animatrixxgamer/crypto`.
4. Set **Root Directory** to `docs`.
5. Leave the build command empty. It is a static page.
6. Click **Deploy**.

You get a URL like `https://crypto.vercel.app`. Every push makes a new deploy.
For a one-off test with no account, drop the `docs` folder on
<https://vercel.com/drop>.

## 3. Put the token on a public testnet

The token is the one part of the lab that belongs on a real network. Use a
testnet, never mainnet.

Short version:

1. Make a new throwaway account in MetaMask.
2. Get free test ETH from <https://sepoliafaucet.com>.
3. Put the key and an RPC URL in `crypto-lab/.env`.
4. Run the deploy script.

```bash
cd crypto-lab
cp .env.example .env      # fill in SEPOLIA_RPC_URL and PRIVATE_KEY
node token/deploy.mjs
```

The script prints a link like
`https://sepolia.etherscan.io/address/0x...`. Share that link. It is public proof
that the token exists.

The full steps, the faucets and the other testnets are in
[crypto-lab/README.md](crypto-lab/README.md), section 4.3.

The test ETH and the FUN tokens are worth nothing. Anyone can see them. No one
can sell them for money.

Prefer no install? Use Remix in the browser. See section 4.4 of the same file.

## 4. Host a Node server (Render, free)

Some projects need a server that answers requests. GitHub Pages cannot do that.

Render gives one free web service. It is enough for a small test.

A server must keep running. It must not exit after it does its work. A one-off
script is not a server, so `node scripts/demo.mjs` will not work here. That
script finishes in about 20 seconds, and Render then reports a crash.

This repo has a small server for the page: `docs/serve.mjs`. It uses no
packages. It reads `PORT` and it listens on `0.0.0.0`.

Try it on your computer first:

```bash
node docs/serve.mjs
# open http://127.0.0.1:3000
```

Then set it up on Render:

1. Push your code to GitHub.
2. Open <https://render.com> and sign in with GitHub.
3. Click **New** → **Web Service**.
4. Pick the repository.
5. Leave **Root Directory** empty. The start file sits in `docs`.
6. Set **Build Command** to `echo no build step`.
7. Set **Start Command** to `node docs/serve.mjs`.
8. Set **Instance Type** to **Free**.
9. Add your secrets under **Environment**. Never put them in the code.
10. Click **Create Web Service**.

Wait for the log line `Static page on http://0.0.0.0:3000/`. Then open the URL
that Render shows.

Render needs two things from your server:

- It must listen on `0.0.0.0`, not `127.0.0.1`.
- It must listen on the port in the `PORT` environment variable.

Most app servers need a change to do this. Check yours before you deploy it. A
server that exits is not a web service.

The vanish panel does not do either by default. It reads `ADMIN_PORT` and binds
`127.0.0.1`. So it will not run on Render as it is. Keep the panel local.

Free plan limits:

- The service sleeps after 15 minutes with no traffic.
- The next visitor waits about one minute for it to wake.
- Files on disk are lost on each restart.
- The free hours are limited to 750 a month.

Do not use a free service for anything that must stay up.

## 5. Use your own domain (optional)

1. Buy a domain from any seller.
2. For GitHub Pages: open **Settings** → **Pages** → **Custom domain**, type the
   domain and save.
3. At the seller, add a `CNAME` record that points to
   `animatrixxgamer.github.io`.
4. Wait for the DNS check. GitHub adds HTTPS for you.

The page may show a warning until HTTPS is ready. That can take an hour.

## 6. Keep secrets out of the site

- A static page has no secrets. Anything in the HTML is public.
- Put secrets in the host's **Environment** page, not in a file in the repo.
- The vanish panel password comes from `ADMIN_PASSWORD`. Do not reuse a real
  password.
- The `PRIVATE_KEY` in `.env` must belong to a throwaway testnet account.

## 7. When the site does not work

| Problem | Likely cause |
|---|---|
| `404` on the page | No `index.html` at the top of the source folder |
| Render says the service exited | Start Command runs a script that ends, not a server |
| Page shows the README | Source folder is `/` and the file is `README.md` |
| Publish does nothing | Repository is private, or Pages is off |
| Build fails on Render | Wrong **Root Directory**, or `npm ci` needs a lockfile |
| Render says the port is wrong | Server listens on `127.0.0.1`, or ignores `PORT` |
| Server sleeps, first load is slow | Normal on the free plan |

## Checklist

- [ ] No `.env` or key in the pushed files.
- [ ] `docs/index.html` exists, and Pages is set to `main` + `/docs`.
- [ ] The Render Start Command runs `docs/serve.mjs`, which stays up.
- [ ] Token is on Sepolia, not mainnet.
- [ ] Secrets are in the host's environment page.
- [ ] The page says it is a testnet demo with no real money.

Testnet and local only. Nothing here is for real money.
