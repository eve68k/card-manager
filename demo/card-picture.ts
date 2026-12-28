type CardText = { name: string; affiliation: string; accent: string };

const WIDTH = 1075;
const HEIGHT = 650;
const JPEG_QUALITY = 0.85;

export async function drawCardPicture({ name, affiliation, accent }: CardText) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) return null;

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = accent;
  context.fillRect(0, 0, 36, HEIGHT);
  context.fillStyle = "#1c1d22";
  context.font = "600 84px sans-serif";
  context.fillText(name, 110, 330);
  context.fillStyle = "#5d5f6b";
  context.font = "38px sans-serif";
  context.fillText(affiliation, 110, 180, WIDTH - 160);
  context.font = "30px sans-serif";
  context.fillText("https://example.com", 110, 540);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
  );
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}
