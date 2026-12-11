(() => {
'use strict';
if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
const sparks = document.querySelector('.embers');
for (let i=0;i<15;i++) {
  const spark = document.createElement('i');
  spark.style.left = (54 + Math.random()*11)+'%';
  spark.style.top = (58 + Math.random()*19)+'%';
  spark.style.animationDelay = (-Math.random()*5)+'s';
  spark.style.animationDuration = (2.8 + Math.random()*2.3)+'s';
  sparks.append(spark);
}

})();
