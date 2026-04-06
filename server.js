import express from "express";
import fetch from "node-fetch";

const app = express();

/* 🔥 REMPLACE ICI */
const API_KEY = "AIzaSyCM4J24vWu8hmc0XAK80o3gt4RB785gcs4";
const PLAYLIST_ID = "PLxGpajqm6Ho_GwBcLPfC_KNEzyoyDw0Hs";

let cache = {
  total: 0,
  lastUpdate: 0
};

app.get("/api/views", async (req, res) => {

  try{

    /* 🔒 cache 10 minutes */
    if(Date.now() - cache.lastUpdate < 1000 * 60 * 10){
      return res.json({ total: cache.total });
    }

    let total = 0;
    let nextPageToken = null;

    do{

      let url = `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=${PLAYLIST_ID}&key=${API_KEY}`;

      if(nextPageToken){
        url += `&pageToken=${nextPageToken}`;
      }

      let r = await fetch(url);
      let data = await r.json();

      if(!data.items) break;

      let ids = data.items
        .map(v => v.contentDetails.videoId)
        .join(",");

      let r2 = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ids}&key=${API_KEY}`);
      let data2 = await r2.json();

      if(data2.items){
        data2.items.forEach(v=>{
          total += parseInt(v.statistics.viewCount || 0);
        });
      }

      nextPageToken = data.nextPageToken;

    }while(nextPageToken);

    cache = {
      total,
      lastUpdate: Date.now()
    };

    res.json({ total });

  }catch(e){
    res.status(500).json({ error: true });
  }

});

app.listen(3000, () => {
  console.log("Server running on http://localhost:3000");
});