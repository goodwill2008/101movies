// TMDB image proxy: serves poster/backdrop images through our own domain so
// they load for visitors whose networks block image.tmdb.org (e.g. mainland
// China). Only TMDB image paths are allowed; responses are edge-cached.
const IMAGE_PATH_RE =
  /^t\/p\/(w\d+|original)\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)$/;

export const onRequestGet: PagesFunction = async (context) => {
  const url = new URL(context.request.url);
  const p = (url.searchParams.get("p") || "").trim();
  if (!IMAGE_PATH_RE.test(p)) {
    return Response.json(
      { error: "Invalid image path" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  let upstream: Response;
  try {
    upstream = await fetch(`https://image.tmdb.org/${p}`, {
      headers: { Accept: "image/*" },
    });
  } catch {
    return Response.json(
      { error: "Failed to fetch image" },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!upstream.ok) {
    return Response.json(
      { error: "Image not found" },
      { status: upstream.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const contentType = upstream.headers.get("content-type") || "image/jpeg";
  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control":
        "public, max-age=86400, s-maxage=2592000, stale-while-revalidate=86400",
    },
  });
};
