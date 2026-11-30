export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return new Response(JSON.stringify({service:"PlanejaAula API",status:"online",generation:"disabled"}), {headers});
    }
    return new Response(JSON.stringify({error:"Geração ainda não habilitada."}), {status:503,headers});
  }
};
