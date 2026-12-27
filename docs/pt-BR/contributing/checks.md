# Rode as verificações

::: tip Em resumo
Dois comandos verificam o código: `dotnet build` e `dotnet test`. Eles não precisam do Docker nem de um banco de dados
rodando. Os 17 testes cobrem as regras e a lista da aplicação web e o JSON de um evento, e nada mais. Esta página diz como
rodá-los, o que eles provam, o que nenhum teste olha e como verificar esta documentação.
:::

## Uma revisão antes de a pasta sair da mesa {#proofreading-before-the-folder-leaves-the-desk}

Antes de alguém entregar uma pasta, um colega a lê. O colega encontra erros de ortografia e contas que não fecham. Não
descobre se a caixa de correio lá fora está quebrada. Os dois tipos de verificação são úteis, desde que você saiba qual
foi feito.

## Do que você precisa {#what-you-need}

O SDK do .NET 11 basta para o código. Para a documentação você precisa do Node.js 24.
[O que instalar](/pt-BR/run/prerequisites) tem os detalhes. Rode os comandos na raiz do repositório.

Pare o exemplo antes, se ele estiver rodando. No Windows, os arquivos de um programa em execução ficam travados, então o
build não consegue substituí-los.

## Verifique o código {#check-the-code}

```sh
dotnet build
dotnet test
```

`dotnet build` compila todos os projetos em `LoanApplication.EventSourcing.slnx`: os quatro programas, o código
compartilhado, os dois projetos do Aspire e os testes. Na primeira vez, ele também baixa os pacotes. Avisos do compilador
não o interrompem, então leia-os.

`dotnet test` compila o que mudou e roda os testes. Se todos passam, ele termina com o código de saída 0, e se não, com 1.
Um script pode confiar nisso.

Enquanto trabalha numa coisa só, rode só uma parte. O texto depois do `~` precisa aparecer no nome completo do teste:

```sh
dotnet test --filter "FullyQualifiedName~ManualDecisionTests"
```

## O que os testes cobrem {#what-the-tests-cover}

Há um projeto de testes, `LoanApplication.EventSourcing.Underwriting.WebApp.Tests`. Ele usa o
[xUnit](https://xunit.net/), uma biblioteca de testes comum no .NET, em que um método marcado com `[Fact]` é um teste.

| Classe | Testes | Verifica |
|---|---|---|
| `LoanApplicationProjectionTests` | 5 | Cada evento muda um pedido do jeito certo |
| `LoanApplicationStoreTests` | 3 | A lista: busca por id, ordem, ids desconhecidos, "em dia" |
| `ManualDecisionTests` | 6 | Quem pode decidir o quê, e que evento sai |
| `EventStoreExtensionsTests` | 3 | Um evento sobrevive à ida para JSON e à volta, e um ilegível lança uma exceção |

Todos são **testes de unidade**. Eles chamam uma função com valores e olham o que volta:

```csharp
[Fact]
public void Decide_already_decided_is_conflict()
{
    var approved = Pending with { Status = ApplicationStatus.Approved };

    var result = ManualDecision.Decide(approved, DecisionOutcome.Approve, "Jane", "Documents verified", Now);

    Assert.IsType<ManualDecisionResult.Conflict>(result);
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/ManualDecisionTests.cs)

Não há servidor, banco de dados nem relógio nele. `Now` é um valor fixo, então o teste dá a mesma resposta amanhã. Isso
funciona porque as regras são [funções simples](/pt-BR/concepts/business-rules).

## O que nada testa {#what-nothing-tests}

| Parte | Um erro apareceria como |
|---|---|
| As faixas de score no Decision Engine | Um score 7 que vai parar com um analista |
| Os dois workers: posições, estacionamento, reconexão | Pedidos que param de andar |
| Ler eventos antigos com classes que mudaram | Eventos antigos que já não podem ser lidos |
| Os endpoints HTTP | Um código de status errado |
| A verificação de versão com um KurrentDB de verdade | Duas decisões para um pedido |
| O JavaScript das duas páginas | Uma página vazia ou um erro no console do navegador |
| O AppHost | Um programa que não inicia ou não encontra o KurrentDB |

Isto é um exemplo, e você vê a maioria desses erros logo que o experimenta. Para um setor de empréstimos de verdade, as
três primeiras linhas precisariam de testes antes de qualquer outra coisa.

Então, depois de uma mudança, também [inicie o exemplo](/pt-BR/run/aspire) e
[mande um pedido até o fim](/pt-BR/run/try-it): um que é decidido automaticamente e um que você mesmo decide. Se você
mudou um worker ou um evento, reinicie também a aplicação web e confira se os pedidos antigos ainda estão lá. Isso prova
que os eventos antigos ainda podem ser lidos.

::: details Mais fundo: como as partes sem teste poderiam ser testadas
**As faixas de score** ficam dentro de `DecideOnCreditScore`, entre a leitura do evento e a chamada ao banco de dados. Se
você mover os três ramos do `if` para uma função própria, que recebe um `CreditChecked` e devolve um evento, consegue
testar os scores 4, 5, 6 e 7 do mesmo jeito que a decisão manual.

**Eventos antigos** também não precisam de um banco de dados. `EventStoreExtensionsTests` grava e lê com a mesma classe,
então continua passando depois que alguém renomeia um campo. Outro teste poderia ter o JSON de um evento antigo como texto
e verificar que as classes atuais ainda o leem. [Mudar eventos](/pt-BR/beyond/changing-events) explica por que isso
importa.

**Os workers e a verificação de versão** precisam de um KurrentDB de verdade. O
[Testcontainers](https://dotnet.testcontainers.org/) inicia um num contêiner enquanto o teste dura. Esses testes são mais
lentos e precisam do Docker, então costuma haver poucos.

**Os endpoints** podem ser chamados sem rede, com a
[`WebApplicationFactory`](https://learn.microsoft.com/aspnet/core/test/integration-tests).
:::

## O que o GitHub verifica {#what-github-checks}

Um **workflow** é uma lista de comandos que o GitHub roda sozinho, por exemplo a cada pull request. O repositório tem
dois, e os dois tratam da documentação:

- [`docs.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.github/workflows/docs.yml) gera este site quando algo em `docs/` muda, e o publica a partir da branch
  `main`.
- [`book.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.github/workflows/book.yml) gera os livros em PDF.

**Nenhum workflow compila ou testa o código .NET.** Um pull request que quebra o build não recebe nenhuma marca vermelha.
Até isso mudar, a verificação na sua própria máquina é a única. Um workflow para isso precisaria de três passos: baixar o
código, instalar o .NET 11, rodar `dotnet test`.

## Verifique a documentação {#check-the-documentation}

As páginas que você está lendo são arquivos Markdown em `docs/`. Se você mudou uma, rode isto naquela pasta:

```sh
npm ci
npm run build
```

`npm ci` instala as ferramentas, e você só precisa dele na primeira vez ou quando elas mudam. O build para com um erro
quando um link leva a uma página que não existe, e quando falta uma página ou uma seção em um dos idiomas.

O build não percebe quando uma página está **errada**. Se você mudar um evento, um endpoint ou uma configuração, olhe
também [Eventos e streams](/pt-BR/reference/events), [API HTTP e hub](/pt-BR/reference/http-api) e
[Configuração](/pt-BR/reference/configuration), nos dois idiomas.

[Edite este site](/pt-BR/contributing/docs) explica o resto, inclusive os livros.

<div class="deeper">

**Para ir mais fundo:** [Acrescente um evento novo](/pt-BR/contributing/add-an-event) é um exercício que começa com um
teste que falha. [Regras como funções simples](/pt-BR/concepts/business-rules) mostra por que estes testes podem ser tão
curtos.

</div>
