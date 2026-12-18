/**
 * Frases de exemplo, escritas do jeito que as pessoas escrevem nas anotações, para ensinar o
 * classificador de temas. Os gatilhos de themes.ts pegam palavras exatas; estas frases
 * ensinam o sentido ("não consigo desligar a cabeça" é ansiedade, sem a palavra ansiedade).
 * A chave é o nome do tema em themes.ts.
 */
export const themeExamples: Record<string, string[]> = {
  'Ansiedade e preocupação': [
    'não consigo desligar a cabeça à noite pensando nas contas',
    'fico pensando no que pode dar errado amanhã',
    'meu coração acelera só de pensar na entrevista',
    'tenho medo do que vai acontecer com o resultado do exame',
  ],
  Medo: [
    'tenho pavor de ficar sozinho em casa de noite',
    'sinto um frio na barriga e quero fugir',
    'meu filho tem pesadelos e acorda assustado',
  ],
  'Tristeza e desânimo': [
    'acordei sem vontade de levantar da cama',
    'parece que nada mais tem graça',
    'estou para baixo faz semanas e não sei explicar',
  ],
  'Luto e morte': [
    'minha avó partiu para a glória ontem',
    'perdi meu pai e a casa ficou vazia',
    'o culto fúnebre do irmão foi hoje',
  ],
  Perdão: [
    'não consigo esquecer o que ela me fez',
    'preciso liberar quem me machucou',
    'meu irmão me traiu e eu guardo isso no coração',
  ],
  'Culpa, pecado e arrependimento': [
    'fiz uma coisa que desagradou a Deus e me sinto sujo',
    'voltei a cair no mesmo erro de novo',
    'quero confessar e começar de novo',
  ],
  Gratidão: [
    'hoje só quero agradecer por tudo que Deus fez',
    'consegui pagar a dívida, glória a Deus',
    'reconheço o cuidado do Senhor em cada detalhe',
  ],
  Alegria: [
    'meu coração está transbordando hoje',
    'o culto foi uma festa, todo mundo sorrindo',
    'que dia bom, estou leve e sorrindo à toa',
  ],
  'Fé e dúvida': [
    'às vezes me pergunto se Deus está mesmo ouvindo',
    'quero crer mesmo sem ver a resposta',
    'como manter a confiança quando nada muda',
  ],
  Esperança: [
    'ainda vai dar certo, eu sei que vai',
    'espero um dia novo depois dessa fase',
    'olho para frente esperando a promessa se cumprir',
  ],
  Amor: [
    'quero aprender a amar como Cristo amou',
    'o amor verdadeiro se doa sem esperar nada',
    'como amar quem é difícil de conviver',
  ],
  'Casamento e relacionamento': [
    'eu e meu esposo estamos brigando muito',
    'estou namorando e quero fazer do jeito certo',
    'nosso casamento esfriou e quero reacender',
  ],
  'Família e filhos': [
    'meu filho adolescente está rebelde e afastado',
    'quero criar meus filhos no caminho do Senhor',
    'minha mãe e meu pai não se falam mais',
  ],
  'Trabalho, dinheiro e provisão': [
    'fui demitido e as contas estão chegando',
    'o aluguel venceu e não tenho como pagar',
    'estou procurando uma vaga faz meses',
    'abri meu negócio e as vendas caíram',
  ],
  'Doença e cura': [
    'o médico deu o diagnóstico e fiquei sem chão',
    'minha tia vai fazer cirurgia semana que vem',
    'estou internado esperando o resultado',
  ],
  'Cansaço e falta de forças': [
    'estou esgotado, trabalho demais e não descanso',
    'não aguento mais carregar tudo sozinho',
    'minhas forças acabaram nessa semana',
  ],
  Solidão: [
    'ninguém me procura, me sinto invisível',
    'mudei de cidade e não conheço ninguém',
    'passo o fim de semana inteiro sem conversar com alguém',
  ],
  'Sabedoria e decisões': [
    'não sei se aceito a proposta ou fico onde estou',
    'preciso escolher a faculdade e estou dividido',
    'quero direção antes de tomar essa decisão',
  ],
  'Paciência e espera': [
    'faz anos que oro pela mesma coisa',
    'a resposta está demorando e eu quero desistir',
    'aprender a esperar o tempo de Deus',
  ],
  'Oração': [
    'quero ter uma vida de intimidade no quarto secreto',
    'acordei de madrugada para buscar a Deus',
    'pedidos para a reunião de clamor de sexta',
  ],
  'Espírito Santo, batismo e Pentecostes': [
    'quero ser batizado com o Espírito e falar em línguas',
    'o fogo caiu no culto de quinta e a igreja se derramou',
    'como foi o dia de Pentecostes no cenáculo',
  ],
  'Dons espirituais e ministério': [
    'Deus está me chamando para pregar e eu tenho receio',
    'quero descobrir qual é o meu dom na igreja',
    'recebi uma palavra de profecia sobre o ministério',
  ],
  'Salvação': [
    'aceitei Jesus semana passada e quero entender o que mudou',
    'como explicar o plano de salvação para meu vizinho',
    'nascer de novo não é mudar de religião',
  ],
  'Tentação e vícios': [
    'estou lutando para largar o cigarro',
    'voltei para a pornografia e quero me libertar',
    'o celular está tomando todo o meu tempo com Deus',
  ],
  Raiva: [
    'perdi a cabeça e gritei com meus filhos',
    'fico nervoso no trânsito e falo besteira',
    'sinto o sangue ferver quando me contrariam',
  ],
  'Orgulho e humildade': [
    'achei que era melhor que os outros irmãos',
    'tenho dificuldade de pedir desculpas',
    'quero servir sem precisar de reconhecimento',
  ],
  'Proteção e batalha espiritual': [
    'sinto uma opressão em casa de noite',
    'orar pela casa e ungir as portas',
    'a guerra é espiritual e não contra pessoas',
  ],
  'Vitória e superação': [
    'passei no concurso depois de três tentativas',
    'o que era impossível Deus fez acontecer',
    'saí daquela fase de cabeça erguida',
  ],
  'Evangelismo e missão': [
    'vamos sair para evangelizar na praça no sábado',
    'quero ganhar meus colegas de trabalho para Cristo',
    'oferta para os missionários no campo',
  ],
  'Fidelidade de Deus e promessas': [
    'Deus cumpriu o que falou comigo há anos',
    'Ele nunca me deixou faltar nada',
    'o Senhor não mente, o que prometeu vai fazer',
  ],
};
