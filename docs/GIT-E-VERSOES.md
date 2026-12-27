# Git e versões

O que a próxima build usa aparece nos chips do card. Clicar no chip é o único jeito de mudar.

## Branch da build

Escolher uma branch no card nunca troca a branch da pasta do projeto.

| Alvo | Onde gera | O que entra |
| --- | --- | --- |
| A branch que está aberta | Na própria pasta do projeto | Tudo, inclusive o que não foi commitado |
| Outra branch ou um commit | Na cópia para builds (`git worktree`) | Só o que está commitado |

- A regra fica em `src-tauri/src/build_source/`. A pasta do projeto nunca passa por checkout, stash ou reset.
- **Pull: sim** busca a branch e avança (`fast-forward`). Se ela divergiu ou o remoto não respondeu, a build para
  com o motivo. **Pull: não** funciona sem internet e usa os commits que já estão no PC.
- A cópia é uma por projeto, em `<raiz>\<Projeto>-<id curto>`. `Intermediate` e `Saved` ficam entre uma build e
  outra, então só a primeira demora mais. A raiz padrão vai para o disco do projeto.
- Uma pasta escolhida à mão só é usada se estiver vazia ou se foi criada pelo app. Com uma branch aberta nela ou
  arquivos alterados por alguém, a build é recusada.
- Num lote (várias builds em um clique), a primeira build fixa o commit e as outras usam o mesmo.

## Versão da build

| Escolha | Resultado |
| --- | --- |
| Próxima | Maior versão conhecida, mais um na última parte do formato |
| A mesma de novo | A última versão, em outra configuração ou por cima da mesma |
| Digitada | Exatamente o que foi digitado, no formato do projeto |

- "Conhecida" soma o histórico deste PC, o registro do perfil e, com o Google Drive ligado, as builds de todo o time
  (`src-tauri/src/version_history/`). Um perfil desatualizado não volta o número.
- A versão é decidida no começo da build, não no clique. Uma build que falha antes de gerar o pacote devolve o
  número. Uma que gerou o pacote e falhou no envio fica com ele.
- As builds de um mesmo clique dividem a versão. A escolha vale para um clique e depois volta para "Próxima".
- Gerar de novo a mesma versão, configuração e plataforma substitui a pasta, o ZIP e o arquivo no Drive. Uma
  configuração diferente ganha nome próprio.

### Registro no Google Drive

A pasta `_UnrealBuildStudio`, dentro do destino do projeto, guarda um arquivo vazio por build com versão,
configuração, plataforma, autor e estado. Ao começar, o app cria o registro "gerando" e lê a pasta outra vez: se
duas pessoas pegaram o mesmo número, quem registrou depois passa para o próximo. Um registro "gerando" vence em
12 horas.

Sem resposta do Drive, a versão sai da última consulta salva e do histórico deste PC, com aviso no log. Se alguém
gerou o mesmo número nesse meio tempo, o evento `version-conflict` avisa quando a conexão volta e o chip da versão
mostra quem foi.
