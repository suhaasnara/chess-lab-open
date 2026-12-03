Stockfish 18 (lite, single-threaded WebAssembly), as served by Think Ahead

  stockfish-18-lite-single.js / .wasm: unmodified files from the stockfish.js npm package, version 18.0.8
  (https://www.npmjs.com/package/stockfish/v/18.0.8, tarball
  https://registry.npmjs.org/stockfish/-/stockfish-18.0.8.tgz), copyright the Stockfish developers
  (see the AUTHORS file in https://github.com/official-stockfish/Stockfish).

License: GNU General Public License version 3. The full text is in Copying.txt, next to this file.

Corresponding source:
  - the engine: the Stockfish 18 release, https://github.com/official-stockfish/Stockfish/releases
  - the WebAssembly build and its JavaScript wrapper: https://github.com/nmrugg/stockfish.js (version 18.0.8;
    the npm tarball above holds the same build)

Think Ahead's own code (MIT) runs this engine in a Web Worker and talks to it over UCI; it does not modify or link
into it. See CREDITS.md in https://github.com/suhaasnara/chess-lab-open for every licence in the site.
