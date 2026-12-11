# Formularz Zdalnego Dostępu (VPN) – aplikacja webowa

Lekka aplikacja (Node.js + Express + vanilla JS) odwzorowująca 100% pól z
`Formularz_VPN.xlsx` (ver. 2.0) z walidacją na żywo, obsługą PL/EN,
autozapisem, eksportem/importem TXT i generowaniem PDF (Puppeteer).

Repozytorium: https://github.com/michaszek02pl/formularzvpn2.git

## Wymagania

- Node.js 18+ (testowano na v22)
- Linux: biblioteki Chromium/Chrome (jeśli systemowy `chromium` lub
  `google-chrome` jest zainstalowany, serwer użyje go automatycznie;
  w przeciwnym razie używany jest Chrome zainstalowany przez pakiet `puppeteer`
  podczas `npm install`)

## Instalacja

```bash
npm install
```

## Uruchomienie

```bash
npm start
```

Następnie otwórz w przeglądarce: **http://localhost:33001**
(domyślny port to 33001; można go zmienić: `PORT=8080 npm start`).
Alternatywny punkt wejścia: `python3 app/main.py` (uruchamia ten sam serwer;
obsługuje też `--screenshot plik.png`).

## Funkcje

- **Walidacja na żywo** – przy wpisywaniu i `blur`: e-mail, telefon (9 cyfr,
  opcjonalny `+48`), NIP (suma kontrolna), KRS, adresy IP/CIDR, daty
  (min. 2000 r., „do dnia” ≤ dziś+rok), warunki typu „zamówienie = TAK ⇒
  numer zamówienia wymagany”. Błędne pola: czerwona ramka + animowana
  podpowiedź; poprawne: dyskretna zielona ramka z „✓”.
- **Dwa języki (PL/EN)** – przełącznik `PL | EN` w nagłówku; tłumaczy cały
  interfejs, podpowiedzi oraz treść PDF, bez utraty wpisanych danych.
- **Trwałość po odświeżeniu** – szkic w `localStorage` (`vpn_form_draft`),
  język w `vpn_form_lang`.
- **Dynamiczne tabele** – w „Zakresie Zdalnego dostępu” i liście osób domyślnie
  widoczny jest jeden wiersz; przycisk „＋ Dodaj wiersz” oraz ✕ przy wierszu
  pozwalają dowolnie zarządzać liczbą wierszy (do 15 / 10 tak jak w Excelu).
  Usunięcie wiersza przesuwa dane, a liczba wierszy przetrwa odświeżenie strony.
- **Zapamiętani klienci** – po każdym PDF firma+NIP trafia do listy
  (`vpn_saved_clients`); kliknięcie „chipa” uzupełnia dane. Przycisk
  „Wyczyść pola” kasuje szkic, zachowując listę klientów.
- **Eksport/import TXT** – plik `KLUCZ=WARTOŚĆ` z komentarzami-etykietami,
  UTF-8, nazwa `formularz_vpn_RRRR-MM-DD_GG-mm.txt`.
- **PDF A4** – `POST /api/generate-pdf`: serwer ponownie waliduje dane,
  renderuje szablon HTML z logo `public/orlen.png` i zapisuje plik
  `[numer umowy]+[nazwa klienta]+[data].pdf` w `generated_pdfs/`,
  jednocześnie zwracając go do pobrania w przeglądarce. Przycisk „Generuj PDF"
  znajduje się na samym dole formularza i jest zawsze klikalny: dopóki wymagane
  pola nie przejdą walidacji, jest
  wizualnie zablokowany, a obok niego wyświetla się licznik braków
  („Do uzupełnienia: N"); kliknięcie wtedy pokazuje podpowiedź i przenosi fokus
  do pierwszego problematycznego pola. Po wypełnieniu obowiązkowych pól
  przycisk odblokowuje się, a kliknięcie pobiera gotowy PDF do przeglądarki.

## Struktura

```
form-schema.json      – schemat wszystkich pól z Excela (typy, walidacje, PL/EN)
server.js             – Express + Puppeteer (+ tryb --screenshot plik.png)
lib/pdf-template.js   – szablon PDF (odwzorowanie formularza)
public/               – index.html, styles.css, app.js, js/validator.js, orlen.png
generated_pdfs/       – zapisywane PDF-y
scripts/              – inspect_xlsx.js (odczyt Excela), ui_smoke.js, test_post.js
```

## Testy

```bash
./verify.sh   # syntax + testy UI w headless Chrome + test API generowania PDF
```
