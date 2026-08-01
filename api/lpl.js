export default async function handler(req, res) {

  try {

    const url =
      "https://esports-api.lolesports.com/persisted/gw/getLive";

    const response = await fetch(url, {
      headers: {
        "x-api-key":
        "5d4f8e3d0f0f4f6e9c9f"
      }
    });


    const data = await response.json();


    const events =
      data?.data?.schedule?.events || [];


    // 找LPL比赛
    const lplGames = events.filter(e => {

      const name =
      e?.league?.name || "";

      return (
        name.includes("LPL") ||
        name.includes("China") ||
        name.includes("League of Legends Pro League")
      );

    });


    res.status(200).json({

      success:true,

      count:lplGames.length,

      matches:lplGames

    });


  } catch(error){

    res.status(500).json({

      success:false,

      error:error.message

    });

  }

}
