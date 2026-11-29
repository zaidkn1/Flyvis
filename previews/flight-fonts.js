/* Isolated visual comparison; no booking or default typography settings are changed. */
(() => {
  const choices={inter:'Inter','dm-sans':'Flyvis Results',poppins:'Poppins'};
  const key=new URLSearchParams(location.search).get('font');
  if(!choices[key])return;
  document.body.dataset.fontPreview=key;
  document.title=`${key==='dm-sans'?'DM Sans':choices[key]} — Flight results font preview`;
  document.fonts.load(`600 16px "${choices[key]}"`).then(async faces=>{
    await document.fonts.ready;
    document.body.dataset.fontPreviewReady=faces.length?'true':'fallback';
  }).catch(()=>{document.body.dataset.fontPreviewReady='fallback';});
})();
