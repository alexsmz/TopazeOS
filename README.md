# TopazeOS

Écran d'accueil TV rapide et sans publicité, pour **Google TV / Android TV**, **LG (webOS)** et **Samsung (Tizen)**.

Ce dépôt reprend le projet open source [Free My TV](https://github.com/simbasjungles/free-my-tv) (licence MIT). La version webOS y est publiée sous le nom **TopazeOS** (`io.topazeos`).

## Structure

- `app/` — application Android (Java, compilée sans Gradle)
- `web/` — écran d'accueil web partagé (LG et Samsung)
- `webos/` — empaquetage et installation pour les TV LG
- `tizen/` — empaquetage et installation pour les TV Samsung
- `tools/` — scripts utilitaires (traduction, aperçu, vérifications, etc.)
- `docs/` — documentation / site statique
- `icones/`, `backgrounds/`, `screensaver/` — icônes, fond d'écran et photos d'économiseur
- `build.sh` — compilation de l'APK Android
- `config.example.properties` — modèle de configuration locale

## Reprendre le projet sur un autre ordinateur

```bash
git clone git@github.com:alexsmz/TopazeOS.git
cd TopazeOS
cp config.example.properties config.properties
```

Édite ensuite `config.properties` (ville, région, options d'affichage, clés API optionnelles). **Ne commite jamais** ce fichier, ni le keystore de signature (`freemytv.keystore`), créé localement au premier build Android.

### Android / Google TV

Prérequis : JDK 17+, Android SDK (build-tools 34+, platform android-34) et `adb`. Sur macOS :

```bash
brew install --cask temurin android-commandlinetools android-platform-tools
sdkmanager "build-tools;34.0.0" "platforms;android-34"
./build.sh
```

Le script produit `FreeMyTV.apk`. Conserve le keystore en local : les mises à jour doivent être signées avec la même clé.

### LG webOS

Prérequis : Python 3. Active le mode développeur sur la TV, puis :

```bash
python3 webos/build.py
python3 webos/install.py <IP_DU_TV>
```

### Samsung Tizen

Les scripts d'empaquetage et d'installation sont dans `tizen/` (`build.py`, `install.py`).

## Configuration

`config.example.properties` documente toutes les options (langue, thème, météo, ordre des apps, etc.). Les clés optionnelles (TMDB, Watchmode) restent uniquement dans ton `config.properties` local.
