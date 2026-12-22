# Fuentes

Copias de las fuentes autoalojadas de `samsar-site/public/fonts/`: Space Grotesk 700, Manrope 400 y JetBrains Mono 400. Las tres se distribuyen bajo la SIL Open Font License 1.1.

`scripts/build-svgs.mjs` las reduce a los caracteres que usa cada SVG (con `pyftsubset` de fonttools) y las incrusta en base64, porque GitHub muestra los SVG del README como `<img>` y no permite cargar fuentes externas.
