export function villageAsset(name: string) {
  const root = document.getElementById("root");
  const base = root?.dataset.role ? "../" : import.meta.env.BASE_URL;
  return `${base}village-assets/${name}`;
}
