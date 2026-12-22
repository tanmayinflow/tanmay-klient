// Keep the 01.4 archive and all existing URLs immutable.
import { TRAINER_DAVID as original } from './davidRelease.js';

export const TRAINER_DAVID = Object.freeze({
  ...original,
  "elbowlever": {"base":"/media/david/v4/elbowlever","replaces":"77d039c4b6c7b66dfaf40fd95673365ac4941caa721f0c16bb2104ca62ac713c"},
  "maltese": {"base":"/media/david/v4/maltese","replaces":"db2ae054fdd3c090a581ea96cb35579a8f3ade6637c7140515fd82bf74b5a667"},
  "vi_scap": {"base":"/media/david/v4/vi_scap","replaces":"d81a552b7bf5672d0b4c275ffa0b43ced7f08d0906344086266a6480af666143"},
  "an_cgbench": {"base":"/media/david/v4/an_cgbench","replaces":"cc524f6e7839fe8b9c806808a90023549936071a4e9088ac5f7d9763706e1dd2"},
  "ex26_trx_rollout": {"base":"/media/david/v4/ex26_trx_rollout","replaces":"aa921ddf40edfcb1edeb944bb77e88fb488b911de508bfaf1f270ff444fcc870"},
  "ex26_trx_onearm_press": {"base":"/media/david/v4/ex26_trx_onearm_press","replaces":"95db2636567fb84e8c627cadfc645a9634fcd38c8272d1c57ae05e59ee38b20c"},
  "jg_urdhva_dhanurasana": {"base":"/media/david/v4/pose-883859f0743db6bb","replaces":"5e1f1397d13f1196764bfc5a04f43a4e835ff4ce6b36577681909ba00279898b"},
});
