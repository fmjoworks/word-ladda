# Word Ladder

A multiplayer word ladder game. Each player uses their own phone. Change one letter per turn to get from the start word to the target word.

## How the game works

- The start and target words are 4 or 5 letters, never share a letter, and never repeat a letter.
- One letter changes per turn, and each turn has 1 minute. If time runs out, or the new word isn't in the dictionary, the turn passes to the next player.
- If the dictionary rejects a real word, anyone can tap "It is a word — accept it".
- The winner is whoever placed the most letters of the final word. Equal letters means joint winners, and each gets a point.
- The game also has hints, a full solution, undo, a scoreboard, rounds, and a winner pop-up with confetti.
- The dictionary has about 10,400 English words of 4 and 5 letters (3,630 four-letter, 6,810 five-letter), with British and American spellings.

## Put it online for free (about 10 minutes, once)

You need two free accounts: GitHub (stores the files) and Render (runs the game).

1. **GitHub:** sign up at https://github.com, click **New repository**, name it `word-ladder`, then create it. On the new repository page, click **uploading an existing file**. Drag in everything from this folder: `server.js`, `package.json`, `gamedata.json`, `render.yaml`, `README.md`, and the whole `public` folder. Click **Commit changes**.
2. **Render:** sign up at https://render.com with your GitHub account. Click **New +** → **Web Service** and pick the `word-ladder` repository. Use these settings:
   - Runtime: **Node**
   - Build command: `npm install`
   - Start command: `npm start`
   - Instance type: **Free**

   Click **Create Web Service**. After a couple of minutes Render gives you a link like `https://word-ladder-xxxx.onrender.com`.
3. Open that link on your phone. To keep it like an app, use **Share → Add to Home Screen** on iPhone, or the browser menu → **Install app** / **Add to Home screen** on Android.

## Playing

1. Type your name, choose 4 or 5 letters, and tap **Create game**.
2. Tap **Invite players** to send the link, or tell your friends the 4-letter code to enter under **Join a friend's game**.
3. Everyone plays from their own phone, and moves show up on every phone straight away. If a phone locks or drops signal, it reconnects to the same seat on its own.

## Good to know about the free plan

- The free server goes to sleep after 15 minutes with nobody playing. The first person to open it afterwards waits about a minute while it wakes up. While you're playing, it stays awake.
- When the server sleeps or restarts, games and scores in progress are cleared, so just create a new game. Render's paid plan (about $7 a month) keeps it awake all the time.

## Running it on a computer instead

With Node.js 18 or newer installed, open a terminal in this folder and run `npm install`, then `npm start`. Open http://localhost:3000. Phones on the same Wi-Fi can join using the computer's local address, for example `http://192.168.1.20:3000`.
