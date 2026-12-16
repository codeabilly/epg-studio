function formatXmltvUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())} +0000`
  );
}

export function buildSampleFeedA(): string {
  const base = new Date();
  base.setUTCHours(6, 0, 0, 0);

  const slot = (hoursOffset: number) =>
    formatXmltvUtc(new Date(base.getTime() + hoursOffset * 3600_000));

  return `<?xml version="1.0" encoding="UTF-8"?>
<tv generator-info-name="EuroBroadcast Feed">
  <channel id="bbc1.uk">
    <display-name>BBC One HD</display-name>
    <url>https://www.bbc.co.uk/bbcone</url>
  </channel>
  <channel id="bbc2.uk">
    <display-name>BBC Two HD</display-name>
  </channel>
  <channel id="skynews.uk">
    <display-name>Sky News</display-name>
  </channel>
  <channel id="arte.eu">
    <display-name>ARTE HD</display-name>
  </channel>
  <channel id="eurosport1.eu">
    <display-name>Eurosport 1</display-name>
  </channel>

  <programme start="${slot(0)}" stop="${slot(3)}" channel="bbc1.uk">
    <title lang="en">BBC Breakfast</title>
    <desc lang="en">Live national and international news, weather, and morning interviews from MediaCity.</desc>
    <category>News</category>
    <category>Morning Show</category>
  </programme>
  <programme start="${slot(3)}" stop="${slot(4)}" channel="bbc1.uk">
    <title lang="en">Homes Under the Hammer</title>
    <sub-title lang="en">Manchester &amp; Kent Auctions</sub-title>
    <desc lang="en">Buyers renovate auction properties across the UK with tight turnaround budgets.</desc>
    <category>Lifestyle</category>
    <episode-num system="onscreen">S27E14</episode-num>
  </programme>
  <programme start="${slot(4)}" stop="${slot(5.5)}" channel="bbc1.uk">
    <title lang="en">Bargain Hunt</title>
    <desc lang="en">Two teams scour an antiques fair to turn a profit at auction.</desc>
    <category>Entertainment</category>
  </programme>
  <programme start="${slot(5.5)}" stop="${slot(7)}" channel="bbc1.uk">
    <title lang="en">BBC News at One</title>
    <desc lang="en">Lunchtime bulletin covering breaking UK and world headlines.</desc>
    <category>News</category>
  </programme>

  <programme start="${slot(0)}" stop="${slot(2)}" channel="bbc2.uk">
    <title lang="en">Sign Zone: Horizon</title>
    <sub-title lang="en">Deep Sea Observatories</sub-title>
    <desc lang="en">Scientists deploy autonomous sensors along mid-ocean ridges to map tectonic activity.</desc>
    <category>Documentary</category>
    <category>Science</category>
  </programme>
  <programme start="${slot(2)}" stop="${slot(4)}" channel="bbc2.uk">
    <title lang="en">Politics Live</title>
    <desc lang="en">Daily analysis of parliamentary debates and policy briefings.</desc>
    <category>News</category>
    <category>Current Affairs</category>
  </programme>

  <programme start="${slot(0)}" stop="${slot(3)}" channel="skynews.uk">
    <title lang="en">Sky News Breakfast</title>
    <desc lang="en">Rolling coverage of financial markets, global affairs, and breaking alerts.</desc>
    <category>News</category>
  </programme>
  <programme start="${slot(3)}" stop="${slot(6)}" channel="skynews.uk">
    <title lang="en">Sky News Today</title>
    <desc lang="en">Live studio reporting and correspondent updates from Westminster and Europe.</desc>
    <category>News</category>
  </programme>

  <programme start="${slot(1)}" stop="${slot(2.5)}" channel="arte.eu">
    <title lang="en">Metropolis</title>
    <sub-title lang="en">Architecture of Nordic Timber</sub-title>
    <desc lang="en">Cultural magazine exploring sustainable urban design in Oslo and Helsinki.</desc>
    <category>Culture</category>
    <category>Documentary</category>
  </programme>
  <programme start="${slot(2.5)}" stop="${slot(4.5)}" channel="arte.eu">
    <title lang="en">Tracks: Electronic Pioneers</title>
    <desc lang="en">Profile of independent modular synth builders and live spatial audio artists.</desc>
    <category>Music</category>
  </programme>

  <programme start="${slot(2)}" stop="${slot(4)}" channel="eurosport1.eu">
    <title lang="en">Alpine Skiing World Cup</title>
    <sub-title lang="en">Men's Giant Slalom - Run 1</sub-title>
    <desc lang="en">Live slope coverage from Val d'Isere.</desc>
    <category>Sports</category>
  </programme>
</tv>`;
}

export function buildSampleFeedB(): string {
  const base = new Date();
  base.setUTCHours(6, 0, 0, 0);

  const slot = (hoursOffset: number) =>
    formatXmltvUtc(new Date(base.getTime() + hoursOffset * 3600_000));

  return `<?xml version="1.0" encoding="UTF-8"?>
<tv generator-info-name="Cinema &amp; Sports Enhanced EPG">
  <channel id="bbc1.uk">
    <display-name>BBC One (Enhanced Metadata)</display-name>
  </channel>
  <channel id="eurosport1.eu">
    <display-name>Eurosport 1 HD</display-name>
  </channel>
  <channel id="film4.uk">
    <display-name>Film4 HD</display-name>
  </channel>
  <channel id="natgeo.int">
    <display-name>National Geographic</display-name>
  </channel>

  <programme start="${slot(0)}" stop="${slot(3)}" channel="bbc1.uk">
    <title lang="en">BBC Breakfast (HD Simulcast)</title>
    <desc lang="en">Morning news magazine with live business, sport, and regional weather updates.</desc>
    <category>News</category>
    <rating><value>TV-G</value></rating>
  </programme>

  <programme start="${slot(0)}" stop="${slot(2)}" channel="eurosport1.eu">
    <title lang="en">UCI Track Champions League</title>
    <sub-title lang="en">London Velodrome Highlights</sub-title>
    <desc lang="en">Full sprint and endurance elimination races from Lee Valley VeloPark.</desc>
    <category>Sports</category>
    <category>Cycling</category>
    <episode-num system="onscreen">S04E05</episode-num>
  </programme>
  <programme start="${slot(2)}" stop="${slot(4)}" channel="eurosport1.eu">
    <title lang="en">FIS Alpine World Cup Live</title>
    <sub-title lang="en">Val d'Isere Giant Slalom - Run 1 &amp; Analysis</sub-title>
    <desc lang="en">Comprehensive live race feed with split-time telemetry and expert commentary.</desc>
    <category>Sports</category>
    <category>Skiing</category>
    <episode-num system="onscreen">S2026E09</episode-num>
  </programme>
  <programme start="${slot(4)}" stop="${slot(6.5)}" channel="eurosport1.eu">
    <title lang="en">Snooker: Home Nations Series</title>
    <sub-title lang="en">Quarter-Final Session</sub-title>
    <desc lang="en">Best of 9 frames live from Edinburgh.</desc>
    <category>Sports</category>
    <category>Snooker</category>
  </programme>

  <programme start="${slot(5)}" stop="${slot(7)}" channel="film4.uk">
    <title lang="en">Arrival</title>
    <desc lang="en">A linguist works with the military to communicate with alien lifeforms after twelve mysterious spacecraft appear around the world.</desc>
    <category>Movie</category>
    <category>Sci-Fi</category>
    <rating><value>12</value></rating>
  </programme>
  <programme start="${slot(7)}" stop="${slot(9.2)}" channel="film4.uk">
    <title lang="en">Portrait of a Lady on Fire</title>
    <desc lang="en">On an isolated island in Brittany at the end of the eighteenth century, a female painter is obliged to paint a wedding portrait of a young woman.</desc>
    <category>Movie</category>
    <category>Drama</category>
    <rating><value>15</value></rating>
  </programme>

  <programme start="${slot(1)}" stop="${slot(2)}" channel="natgeo.int">
    <title lang="en">Drain the Oceans</title>
    <sub-title lang="en">Roman Trade Fleet</sub-title>
    <desc lang="en">Digital bathymetry reveals ancient merchant shipwrecks along the Mediterranean floor.</desc>
    <category>Documentary</category>
    <category>History</category>
    <episode-num system="onscreen">S06E03</episode-num>
  </programme>
  <programme start="${slot(2)}" stop="${slot(3)}" channel="natgeo.int">
    <title lang="en">Air Crash Investigation</title>
    <sub-title lang="en">North Sea Approach</sub-title>
    <desc lang="en">Investigators reconstruct cockpit telemetry to trace a sensor icing anomaly.</desc>
    <category>Documentary</category>
    <episode-num system="onscreen">S24E02</episode-num>
  </programme>
</tv>`;
}
