# Onça

*Stay curious. Think wild.*

Uma landing page interativa em que uma onça-pintada de terno branco e óculos escuros acompanha o cursor enquanto segura uma xícara de café. O fundo dourado da página segue a paleta do vídeo original.

![Landing page em desktop com a manchete à esquerda e a onça olhando para frente à direita](docs/screenshots/desktop.png)

## Como funciona

- Na seção inicial, a onça vira a cabeça na direção do cursor. Quando o ponteiro sai da seção, ela volta suavemente a olhar para frente.
- O Canvas combina um pôster fixo com recortes WebP da cabeça extraídos do vídeo original. Assim, o corpo, a xícara e o fundo permanecem imóveis durante a interação.
- Em telas estreitas, a composição é reorganizada. Dispositivos sem mouse e pessoas que preferem movimento reduzido veem a pose neutra.

<p>
  <img src="docs/screenshots/mobile.png" width="260" alt="Landing page em um celular, com a onça abaixo do título e do botão principal">
  <img src="docs/screenshots/olhar-esquerda.png" width="310" alt="Detalhe da onça olhando para a esquerda em resposta ao movimento do cursor">
</p>

## Rodar localmente

O projeto usa **Vite, TypeScript e Canvas 2D**. Use Node.js 22.15 ou superior.

```sh
npm ci
npm run dev
```

Abra [localhost:5173](http://localhost:5173/). Para inspecionar as poses, acesse o [painel de calibração](http://localhost:5173/?calibrate) em desenvolvimento.

A [documentação técnica](docs/character-animation.md) descreve a calibração, o processamento do vídeo e os testes.
