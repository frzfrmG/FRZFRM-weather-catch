# Jarful

Wild weather. Wild animals. Catch the real weather where you are, and the animals you meet, in jars for your cottage.

Made by FRZFRM. Version 1.1.0. Play it at https://frzfrmg.github.io/FRZFRM-weather-catch/

- **Outside:** the weather where you are through your window, a quick game to catch it, today's errand (made from the real forecast, with one swap a day), things to do, and the weather map.
- **Cottage:** your shelves of jars on the wallpaper you choose, the garden of animals you've scanned (it follows the seasons), and Decorate: wallpapers, rugs, curtains and lamps that arrive as you level up, with a new room now and then. Tap a jar to hear its weather.
- **Play:** Weather Hop and Hide & seek.
- **Lamplight:** after sunset where you are, the cottage goes dusky and the lamps come on (switch it off in Settings).
- **Groups:** private groups for family and friends, with a leaderboard that starts again every Monday. Join with an invite link or a 6-letter code, see each other's catches, and react with a tap (an emoji or a set line, never typed messages). A group sees names, points and jars, never where anyone is or their photos.

- Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0)
- Place names from [BigDataCloud](https://www.bigdatacloud.com/)
- Animals are recognised on the phone with [OpenCLIP](https://github.com/mlfoundations/open_clip) (ViT-B/32 trained on LAION-2B, MIT licence). The 8-bit model files in `spotter/` were converted from the ONNX export in [Tidy](https://github.com/slavabarkov/tidy).

## Groups: the Firebase project

Groups run on a free Firebase project (Anonymous sign-in and Firestore). Without one, the Groups tab stays hidden and the rest of Jarful works as before.

1. In the [Firebase console](https://console.firebase.google.com/), create a project (Google Analytics isn't needed).
2. Security > Authentication > Sign-in method: turn on **Anonymous**. Leave automatic clean-up of anonymous accounts off: players stay anonymous, so it would take them out of their groups after 30 days.
3. Databases & Storage > Firestore > Create database, in production mode (europe-west2 is London).
4. On Firestore's Rules tab, replace everything with `firestore.rules` from this repo and publish.
5. Register a web app (the `</>` icon on the project's home page) and copy its `firebaseConfig` into `groups-config.js`. These values are public; the rules are what protect the data.

The Firebase code (13.5.1, from gstatic) is only fetched by someone who's in a group, starts or joins one, or opens an invite link.
