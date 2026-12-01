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

- **Americano / Mexicano:** du får ny makker hver runde, og alle rangeres hver for seg.
- **Team Americano / Team Mexicano:** du spiller med fast makker.
- **Grupper + sluttspill:** først gruppespill, så A- og B-sluttspill.

Med **TV-knappen** får du baner, klokke og tabell på storskjerm. Når turneringen er ferdig, skriver **Email results** en oppsummering du kan sende til alle som spilte.

## Elo

Alle starter på 1000. Seier gir pluss, tap gir minus. Store seire og seire mot sterkere lag gir mer. Elo bestemmer aldri hvem som spiller mot hvem.

Etter hver kamp regnes endringen slik:

```
endring   = 40 × (1 + margin) × (resultat − forventet)
forventet = 1 / (1 + 10^((motstandere − lag) / 400))
```

- **40:** hvor mye én kamp kan flytte ratingen.
- **margin:** hvor stor seieren var, fra 0 (helt jevnt) til 1 (vant alt). Den regnes som (vinnerens poeng − taperens poeng) / alle poengene i kampen, så 16–8 gir 0,33. En stor seier gir opptil dobbelt så mye som en knepen.
- **resultat:** 1 for seier, 0,5 for uavgjort og 0 for tap.
- **forventet:** sjansen for at laget ditt vinner, fra 0 til 1, ut fra ratingen før kampen. **lag** er snittet av deg og makkeren din, og **motstandere** er snittet av de to dere spiller mot. Tallet 400 bestemmer hvor mye forskjellen teller. Like lag har 0,5. Er dere 100 poeng bedre, er sjansen 0,64, og da gir seier mindre og tap mer.

Makkeren din får samme endring som deg, og motstanderne får den samme med motsatt fortegn. To like lag og 16–8 gir altså ±27.

Hvis du ikke vil være med, huker du av for **Leave out of Elo and stats** i spillerinnstillingene. Da er du ute fra og med den dagen.

## Klubb

Spillere og turneringer deles mellom alle som har samme klubbkode.

- **Medlemmer** kan arrangere turneringer, føre resultater og legge til spillere.
- **Admin** kan i tillegg endre eller slette ferdige turneringer, slette spillere og ta backup.

Klubbkoden er den eneste sikkerheten, og det finnes ingen innlogging per person. Alle i klubben kan derfor endre profilen til alle spillere. Endre bare din egen profil.

La én mobil føre resultatene i hver turnering. Hvis to mobiler endrer samtidig, er det den siste lagringen som gjelder. Har du slettet noe ved en feil, finner du det igjen under **Settings → Recently deleted**.

---

Teknisk dokumentasjon: [docs/technical.md](docs/technical.md)
