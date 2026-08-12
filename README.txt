Command Calendar

Command Calendar is a SharePoint (SPFx) web part that turns events from
your SharePoint lists into an interactive timeline calendar with
swimlanes, with additional Month, Week, and Table views. 

What it does
- Admin panel: site admins point it at any number of source lists
  (site > list > view > columns) and set up categories and swimlanes. A
  SharePoint view doubles as a server-side filter for what shows up.
- Renders titles from calculated HTML columns, cleaned through a strict
  sanitizer, alongside any other columns you declare.
- Zoom and drag through time, hover for details, click to open the list
  item, and filter on up to 8 columns.
- Two sticky time axes: one that rescales as you zoom
  (year/month/day/hour) and a US federal fiscal-week axis (FY Oct 1 -
  Sep 30). Both stay pinned while you scroll.
- Weekly bands labeled relative to this week (T-1, T+0, T+1, ...), which
  also drive the Table view's grouping.
- Styling: admin CSS overrides, a customizable description box, and up to
  11 "style columns" whose values become CSS classes (e.g. Status = "new"
  turns an event green).
- Tie lines: an SVG overlay connects events that share a column value;
  you choose which ties to draw.
- Security: Every request leverages the current user's
  SharePoint session, and all rendered HTML passes through a strict
  sanitizer.

Deploy at site collection
Upload command-calendar.sppkg to the site collection app catalog, add the
app to the site, then create a new full page app. 

DISCLAIMER: THIS CODE IS PROVIDED AS IS WITHOUT WARRANTY 
OF ANY KIND, EITHER EXPRESS OR IMPLIED, INCLUDING ANY IMPLIED 
WARRANTIES OF FITNESS FOR A PARTICULAR PURPOSE, 
MERCHANTABILITY, OR NON-INFRINGEMENT. 
