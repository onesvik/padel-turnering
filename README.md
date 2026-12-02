# Padelo

Arranger padelturneringer fra mobilen. Padelo setter opp rundene, holder styr på resultatene og gir alle spillerne en Elo-rating som følger dem fra turnering til turnering.

## Kom i gang

1. Åpne Padelo i nettleseren på mobilen.
2. Legg appen på hjemskjermen. Da fungerer den også uten nett.
   - **iPhone:** Del → Legg til på Hjem-skjerm
   - **Android:** ⋮ → Legg til på startskjermen
3. Skriv inn **klubbkoden** for å dele spillere og resultater med klubben. Velg **Local only** hvis du bare skal bruke appen selv.

Appen oppdaterer seg selv, og dataene dine blir liggende.

## Turneringer

Velg format, poengtelling, baner og spillere. Trykk på en bane for å føre resultatet. Alt kan angres.

Med **Swap** på runden bytter du spillere selv, eller lag i lagformatene, også med de som sitter over. Baner som har fått resultat, låses. I gruppespill byttes lag bare innenfor samme gruppe, og aldri til en kamp som allerede er spilt.

- **Americano / Mexicano:** du får ny makker hver runde, og alle rangeres hver for seg. I Americano spiller du med og mot så mange forskjellige som mulig. I Mexicano spiller du fra runde 2 med og mot folk som ligger nær deg på tabellen.
- **Team Americano / Team Mexicano:** du spiller med fast makker. I Team Mexicano møter dere lag som ligger nær dere på tabellen.
- **Grupper + sluttspill:** først gruppespill, så A- og B-sluttspill. Velg gruppe for hvert lag selv, eller trykk **Shuffle groups** for å trekke gruppene. Lagene blir som de er.

Med **TV-knappen** får du baner, klokke og tabell på storskjerm. Når turneringen er ferdig, skriver **Email results** en oppsummering du kan sende til alle som spilte.

## Elo

Alle starter på 1000. Seier gir pluss, tap gir minus. Store seire og seire mot sterkere lag gir mer. Knepne tap og tap mot sterkere lag koster mindre. Elo bestemmer aldri hvem som spiller mot hvem.

Etter hver kamp regnes endringen slik:

```
endring   = 40 × (1 + margin) × (resultat − forventet)
forventet = 1 / (1 + 10^((motstandere − lag) / 400))
```

- **40:** hvor mye én kamp kan flytte ratingen.
- **margin:** hvor stor seieren var, fra 0 (helt jevnt) til 1 (vant alt).
- **resultat:** 1 for seier, 0,5 for uavgjort og 0 for tap.
- **forventet:** sjansen for at laget vinner, regnet ut fra snittet av ratingene til spillerne på hvert lag.

Makkeren din får samme endring, og motstanderne får den samme med motsatt fortegn. Det laget ditt vinner, taper det andre laget, så snittet i klubben holder seg rundt 1000.

## Statistikk

**Profilen** til hver spiller viser:

- **Elo** og plassering i klubben, med en graf over utviklingen og høyeste rating (peak).
- **Sessions:** hvor mange turneringer du har spilt.
- **Dynamic duo:** makkeren du har best saldo med (seire minus tap).
- **Kryptonite:** motstanderen du har dårligst saldo mot. Står tom hvis ingen har slått deg oftere enn du har slått dem.
- **Form:** de 10 siste kampene, W for seier, L for tap og D for uavgjort.
- **Partners og Opponents:** seire og tap med og mot hver spiller.

**Stats** viser:

- **Leaderboard:** rangert etter Elo, Win % (andel seire), Sessions eller Points % (andel av poengene du har vunnet). På Win % og Points % havner de med færre enn 5 kamper nederst.
- **Head to head:** to spillere mot hverandre, og hvor ofte de vinner sammen.
- **Tournament winners:** vinnerne av alle ferdige turneringer.

Hvis du ikke vil være med, huker du av for **Leave out of Elo and stats** i spillerinnstillingene. Da er du ute fra og med den dagen.

## Klubb

Spillere og turneringer deles mellom alle som har samme klubbkode.

- **Medlemmer** kan arrangere turneringer, føre resultater og legge til spillere.
- **Admin** kan i tillegg endre eller slette ferdige turneringer, slette spillere og ta backup.

Klubbkoden er den eneste sikkerheten, og det finnes ingen innlogging per person. Alle i klubben kan derfor endre profilen til alle spillere. Endre bare din egen profil.

La én mobil føre resultatene i hver turnering. Hvis to mobiler endrer samtidig, er det den siste lagringen som gjelder. Har du slettet noe ved en feil, finner du det igjen under **Settings → Recently deleted**.

---

Teknisk dokumentasjon: [docs/technical.md](docs/technical.md)
