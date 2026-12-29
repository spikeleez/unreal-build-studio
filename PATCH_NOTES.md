## [v3.2.3] — Hotfix · Build de outra branch sem duplicar o projeto

### Correções

- **Sem cópia do projeto sobrando no PC**: gerar uma branch que não está aberta agora usa uma cópia temporária, apagada sozinha quando a build termina, falha ou é cancelada.
- **Assets sem duplicar**: em projetos com Git LFS, a cópia aproveita os arquivos que o repositório já tem no disco, então fica pronta rápido e quase não ocupa espaço.
- **Limpeza das cópias antigas**: ao abrir, o app apaga as cópias que as versões anteriores deixaram e mostra quanto espaço voltou. Uma cópia que pode ter alterações suas não é apagada nem usada por cima.
- **Manter a cópia entre builds**: opção nova em **Opções de Git › Avançado** para projetos com muito C++, em que compilar só o que mudou vale mais que o espaço.
- **Pull sem pergunta na tela**: o pull antes da build virou uma seta pequena ao lado da branch escolhida, e também está em **Opções de Git**.
