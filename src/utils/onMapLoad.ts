import maplibregl from "maplibre-gl";

export async function onMapLoad(map: maplibregl.Map) {
  const cinema = await map.loadImage("img/cinema.png");
  map.addImage("cinema", cinema.data);
  const smt = await map.loadImage("img/smt.png");
  map.addImage("smt", smt.data);
  const toho = await map.loadImage("img/toho.png");
  map.addImage("toho", toho.data);
  const ichimarukyu = await map.loadImage("img/109.png");
  map.addImage("ichimarukyu", ichimarukyu.data);
  const aeon = await map.loadImage("img/aeon.png");
  map.addImage("aeon", aeon.data);
}
