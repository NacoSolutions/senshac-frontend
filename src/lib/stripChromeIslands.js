export function stripChromeIslands(html) {
  const islandStart = /<div\b[^>]*data-tina-island="[^"]*\/tina-island\/(?:header|footer)\?/gi;
  const divTag = /<\/?div\b[^>]*>/gi;
  let match;
  while ((match = islandStart.exec(html))) {
    divTag.lastIndex = match.index;
    let depth = 0;
    let tag;
    while ((tag = divTag.exec(html))) {
      depth += tag[0][1] === '/' ? -1 : 1;
      if (depth === 0) {
        html = html.slice(0, match.index) + html.slice(divTag.lastIndex);
        islandStart.lastIndex = match.index;
        break;
      }
    }
    if (!tag) break;
  }
  return html;
}
