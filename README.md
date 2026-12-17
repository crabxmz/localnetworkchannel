# LAN Chat

A small web app for private, temporary group chat and file sharing on a local network.

```sh
npm install
npm start
```

Open one of the printed `Network` addresses on any device on the same network. Needs Node.js 18.15 or newer.

## Features

- Text, photos, video, audio and any other file, up to **10 GB** each
- Drag and drop anywhere on the page, paste, or use the 📎 button
- Upload progress with speed, time left, cancel and retry
- Voice messages (browsers only allow the microphone on `localhost` or HTTPS)
- Click your name to change it

## Settings

| Setting | Where | Default |
| --- | --- | --- |
| Port | `PORT` environment variable | `3000` |
| Folder for shared files | `UPLOAD_DIR` environment variable | the project folder |
| Largest file | `MAX_FILE_SIZE` in `server.js` | 10 GB |
| Messages kept | `MAX_MESSAGES` in `server.js` | 100 |

## What is kept

Only the last 100 messages are kept, in memory. A shared file is deleted from the server when its message
drops out of those 100, and leftover files are deleted the next time the server starts.

There is no password: anyone on the network can join and download.
