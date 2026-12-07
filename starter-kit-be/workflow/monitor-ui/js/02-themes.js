/* ---------- Hệ thống 11 Theme đồng bộ Khung HTML + Văn phòng Pixel (tuân thủ skill pixel-ui) ----------
   Nạp ngay sau 02-art.js và trước 03-office.js để PAL đã có bảng màu đúng trước lần dựng cảnh đầu tiên. */
const PAL_BASE=Object.assign({},PAL);
const COLORS_BASE=COLORS.slice();
// 7 sắc thái tính năng tối ưu tương phản cho sàn văn phòng tối (chữ #ffffff trên tiêu đề khối >= 4.2:1, thảm nổi rõ trên sàn tối)
const THEME_DARK_COLORS=['#3366cc','#1c8c62','#c46316','#7c49c2','#c43d70','#13808c','#946c1f'];

const THEME_LIST=[
 {id:'warm',name:'Gỗ Ấm',group:'auto',scheme:'light dark',darkOffice:false,
  desc:'Mặc định Stardew ấm áp · tự theo Sáng/Tối máy',
  swatches:['#6e4327','#f4e7c9','#a86a3c','#c98d58','#3f9a4a'],
  pal:{}},

 {id:'gruvbox',name:'Gruvbox Retro',group:'dark',scheme:'dark',darkOffice:true,
  desc:'Xưởng gỗ óc chó · giảm ánh sáng xanh, êm mắt code đêm',
  swatches:['#282828','#3c3836','#ebdbb2','#fabd2f','#b8bb26'],
  pal:{
   ol:'#141617',wood0:'#3c3836',wood1:'#504945',wood2:'#665c54',wood3:'#928374',
   plank0:'#242220',plank1:'#32302f',plank2:'#3a3634',wall0:'#403c39',wall1:'#4c4642',wall2:'#332f2d',
   skirt0:'#585c49',skirt1:'#6b7058',skirtHi:'#878c72',skirtLine:'#4a4e3e',
   trim:'#504945',trimHi:'#7c6f64',trimLo:'#282828',
   leaf0:'#689d6a',leaf1:'#98971a',leaf2:'#b8bb26',pot0:'#9d432c',pot1:'#cc663b',
   metal0:'#504945',metal1:'#7c6f64',metal2:'#a89984',scr0:'#141617',scr1:'#282828',
   paper:'#ebdbb2',parch:'#d5c4a1',ink:'#282828',ink2:'#665c54',
   run:'#b8bb26',wait:'#fabd2f',bad:'#fb4934',sun:'#fabd2f',lamp:'#fe8019',gold:'#d79921',
   deskTop:'#8f6b47',deskFront:'#6b4e33',deskLeg:'#523b26',
   door0:'#6b4e33',door1:'#856242',doorOpen:'#1d2021',curtain0:'#cc5646',curtain1:'#9d3c30',winFrame:'#d5c4a1',winSill:'#a89984',
   aisle0:'#7a2f26',aisle1:'#a34135',aisleTrim:'#d79921',sofa0:'#456b6e',sofa1:'#598588',sofaLine:'#365457',
   loungeRug:'#689d6a',loungeRugEdge:'#45704a',chair0:'#4c4743',chair1:'#3c3836',chairBase:'#282828',
   bossChair0:'#5a4332',bossChair1:'#7c5c45',
   boardBg:'#282828',boardFrame:'#665c54',boardInk:'#ebdbb2',boardInk2:'#bdae93',boardBad:'#fb4934',
   vendBody:'#9d382c',vendGlass:'#1d2021',shelf0:'#5c4738',shelf1:'#785d4a',
   lampShade:'#fabd2f',sel:'#fabd2f',
   lblBg:'rgba(20,22,23,.92)',lblFg:'#fbf1c7',lblRun:'#b8bb26',lblWait:'#fabd2f',lblIdle:'#bdae93',lblBad:'#fb4934',
   bubRunBg:'#ebdbb2',bubRunFg:'#4a5e10',bubWaitBg:'#fbf1c7',bubWaitFg:'#8f5900',bubIdleBg:'#d5c4a1',bubIdleFg:'#504945',bubBadBg:'#fad2cc',bubBadFg:'#9d1f14',
   codeG:'#b8bb26',codeR:'#fb4934',nightVeil:'rgba(10,12,12,.26)',floorEmptyFg:'#d5c4a1'
  }},

 {id:'everforest',name:'Everforest',group:'dark',scheme:'dark',darkOffice:true,
  desc:'Studio gỗ trong rừng rêu · dịu nhẹ tối đa cho mắt nhạy sáng',
  swatches:['#2d353b','#3d484d','#d3c6aa','#a7c080','#7fbbb3'],
  pal:{
   ol:'#171c1f',wood0:'#3a4540',wood1:'#4c5a52',wood2:'#66786c',wood3:'#859889',
   plank0:'#242b2e',plank1:'#2f383d',plank2:'#364147',wall0:'#3a4648',wall1:'#435153',wall2:'#313c3e',
   skirt0:'#4a6052',skirt1:'#5a7363',skirtHi:'#7a9483',skirtLine:'#3d5044',
   trim:'#4a5950',trimHi:'#687c70',trimLo:'#232a2e',
   leaf0:'#5a8a5e',leaf1:'#83b074',leaf2:'#a7c080',pot0:'#8f523a',pot1:'#b86e50',
   metal0:'#4b565c',metal1:'#7a8478',metal2:'#a7b0a3',scr0:'#171c1f',scr1:'#272e33',
   paper:'#e8dfc8',parch:'#d3c6aa',ink:'#232a2e',ink2:'#56635f',
   run:'#a7c080',wait:'#dbbc7f',bad:'#e67e80',sun:'#dbbc7f',lamp:'#e8c888',gold:'#dbbc7f',
   deskTop:'#7c8872',deskFront:'#57634f',deskLeg:'#434d3d',
   door0:'#5e6e58',door1:'#74876c',doorOpen:'#1a2024',curtain0:'#b86b68',curtain1:'#8f4f4d',winFrame:'#d3c6aa',winSill:'#9da9a0',
   aisle0:'#537062',aisle1:'#6e9180',aisleTrim:'#dbbc7f',sofa0:'#4a6e6b',sofa1:'#5d8784',sofaLine:'#3b5957',
   loungeRug:'#7fbbb3',loungeRugEdge:'#4c7a74',chair0:'#455258',chair1:'#364146',chairBase:'#232a2e',
   bossChair0:'#3d5c52',bossChair1:'#557d70',
   boardBg:'#293136',boardFrame:'#56635f',boardInk:'#e8dfc8',boardInk2:'#b0bbb3',boardBad:'#e67e80',
   vendBody:'#a6585a',vendGlass:'#1a2024',shelf0:'#4e5e54',shelf1:'#677c6f',
   lampShade:'#e8d399',sel:'#dbbc7f',
   lblBg:'rgba(23,28,31,.92)',lblFg:'#e8dfc8',lblRun:'#a7c080',lblWait:'#dbbc7f',lblIdle:'#b0bbb3',lblBad:'#e67e80',
   bubRunBg:'#e8dfc8',bubRunFg:'#395e2c',bubWaitBg:'#f2e6c9',bubWaitFg:'#7a5718',bubIdleBg:'#d3c6aa',bubIdleFg:'#4a5659',bubBadBg:'#f5d2d2',bubBadFg:'#942b2d',
   codeG:'#a7c080',codeR:'#e67e80',nightVeil:'rgba(12,18,20,.26)',floorEmptyFg:'#d3c6aa'
  }},

 {id:'catppuccin',name:'Catppuccin Mocha',group:'dark',scheme:'dark',darkOffice:true,
  desc:'Tím than pastel đêm · chuẩn Linux Rice cực nịnh mắt',
  swatches:['#1e1e2e','#313244','#cba6f7','#a6e3a1','#f38ba8'],
  pal:{
   ol:'#0c0c14',wood0:'#313244',wood1:'#45475a',wood2:'#585b70',wood3:'#7f849c',
   plank0:'#181825',plank1:'#242536',plank2:'#2a2b3f',wall0:'#2b2c40',wall1:'#34354c',wall2:'#222334',
   skirt0:'#45475a',skirt1:'#585b70',skirtHi:'#7f849c',skirtLine:'#383a4c',
   trim:'#45475a',trimHi:'#6c7086',trimLo:'#181825',
   leaf0:'#498a62',leaf1:'#6cc289',leaf2:'#a6e3a1',pot0:'#9c566e',pot1:'#d67a98',
   metal0:'#585b70',metal1:'#7f849c',metal2:'#bac2de',scr0:'#11111b',scr1:'#1e1e2e',
   paper:'#eff1f5',parch:'#cdd6f4',ink:'#1e1e2e',ink2:'#585b70',
   run:'#a6e3a1',wait:'#f9e2af',bad:'#f38ba8',sun:'#f9e2af',lamp:'#f9e2af',gold:'#f9e2af',
   deskTop:'#7f7a9e',deskFront:'#585575',deskLeg:'#413f59',
   door0:'#5e5980',door1:'#76709e',doorOpen:'#11111b',curtain0:'#b4658c',curtain1:'#8a4768',winFrame:'#cdd6f4',winSill:'#9399b2',
   aisle0:'#5b497a',aisle1:'#7962a3',aisleTrim:'#f9e2af',sofa0:'#546aa8',sofa1:'#6b84c9',sofaLine:'#43558a',
   loungeRug:'#89b4fa',loungeRugEdge:'#5878b8',chair0:'#45475a',chair1:'#313244',chairBase:'#1e1e2e',
   bossChair0:'#685299',bossChair1:'#886dc4',
   boardBg:'#1e1e2e',boardFrame:'#585b70',boardInk:'#cdd6f4',boardInk2:'#a6adc8',boardBad:'#f38ba8',
   vendBody:'#b55576',vendGlass:'#11111b',shelf0:'#45475a',shelf1:'#585b70',
   lampShade:'#f9e2af',sel:'#f9e2af',
   lblBg:'rgba(17,17,27,.92)',lblFg:'#cdd6f4',lblRun:'#a6e3a1',lblWait:'#f9e2af',lblIdle:'#a6adc8',lblBad:'#f38ba8',
   bubRunBg:'#eff1f5',bubRunFg:'#1e6632',bubWaitBg:'#fcf2d4',bubWaitFg:'#805800',bubIdleBg:'#dce0e8',bubIdleFg:'#4c4f69',bubBadBg:'#fad7e1',bubBadFg:'#a82048',
   codeG:'#a6e3a1',codeR:'#f38ba8',nightVeil:'rgba(10,10,20,.26)',floorEmptyFg:'#cdd6f4'
  }},

 {id:'nord',name:'Nord Bắc Âu',group:'dark',scheme:'dark',darkOffice:true,
  desc:'Xanh đá Scandinavian · tối giản, độ nhiễu cực thấp',
  swatches:['#2e3440','#3b4252','#88c0d0','#a3be8c','#ebcb8b'],
  pal:{
   ol:'#191d24',wood0:'#2e3440',wood1:'#3b4252',wood2:'#4c566a',wood3:'#6e7b94',
   plank0:'#242933',plank1:'#2f3542',plank2:'#363e4d',wall0:'#373f4e',wall1:'#414a5c',wall2:'#2e3440',
   skirt0:'#4c566a',skirt1:'#5d6a82',skirtHi:'#7b88a1',skirtLine:'#3b4252',
   trim:'#434c5e',trimHi:'#616e87',trimLo:'#242933',
   leaf0:'#5c7d56',leaf1:'#7ea372',leaf2:'#a3be8c',pot0:'#8f534c',pot1:'#b86e65',
   metal0:'#4c566a',metal1:'#76849e',metal2:'#d8dee9',scr0:'#1c2129',scr1:'#2e3440',
   paper:'#eceff4',parch:'#d8dee9',ink:'#2e3440',ink2:'#4c566a',
   run:'#a3be8c',wait:'#ebcb8b',bad:'#e07a84',sun:'#ebcb8b',lamp:'#ebcb8b',gold:'#ebcb8b',
   deskTop:'#7c8899',deskFront:'#566070',deskLeg:'#404854',
   door0:'#5e6d82',door1:'#7587a1',doorOpen:'#1c2129',curtain0:'#a85b64',curtain1:'#82434b',winFrame:'#e5e9f0',winSill:'#9aa5b8',
   aisle0:'#4c6582',aisle1:'#6383a8',aisleTrim:'#ebcb8b',sofa0:'#51708c',sofa1:'#6689aa',sofaLine:'#405970',
   loungeRug:'#88c0d0',loungeRugEdge:'#5e81ac',chair0:'#434c5e',chair1:'#3b4252',chairBase:'#242933',
   bossChair0:'#4c6487',bossChair1:'#6584b0',
   boardBg:'#2e3440',boardFrame:'#5e6a80',boardInk:'#eceff4',boardInk2:'#d8dee9',boardBad:'#e88992',
   vendBody:'#a34f58',vendGlass:'#1c2129',shelf0:'#434c5e',shelf1:'#5e6a80',
   lampShade:'#ebcb8b',sel:'#ebcb8b',
   lblBg:'rgba(25,29,36,.92)',lblFg:'#eceff4',lblRun:'#a3be8c',lblWait:'#ebcb8b',lblIdle:'#d8dee9',lblBad:'#e88992',
   bubRunBg:'#eceff4',bubRunFg:'#335c2a',bubWaitBg:'#faf0d7',bubWaitFg:'#785610',bubIdleBg:'#d8dee9',bubIdleFg:'#3b4252',bubBadBg:'#f7d7da',bubBadFg:'#9e2934',
   codeG:'#a3be8c',codeR:'#e88992',nightVeil:'rgba(14,18,26,.26)',floorEmptyFg:'#eceff4'
  }},

 {id:'tokyonight',name:'Tokyo Night',group:'dark',scheme:'dark',darkOffice:true,
  desc:'Chàm đêm công nghệ · tách lớp rõ ràng, ánh lam dịu mắt',
  swatches:['#1a1b26','#24283b','#7aa2f7','#9ece6a','#f7768e'],
  pal:{
   ol:'#0c0d14',wood0:'#24283b',wood1:'#323854',wood2:'#485178',wood3:'#6b77a8',
   plank0:'#151621',plank1:'#1e2030',plank2:'#25283b',wall0:'#23273d',wall1:'#2b304a',wall2:'#1b1e30',
   skirt0:'#3b4261',skirt1:'#4a5378',skirtHi:'#6975a3',skirtLine:'#2d324a',
   trim:'#343a57',trimHi:'#525c85',trimLo:'#13141c',
   leaf0:'#42875a',leaf1:'#6bb576',leaf2:'#9ece6a',pot0:'#944c5e',pot1:'#c2677d',
   metal0:'#485178',metal1:'#707ca8',metal2:'#a9b1d6',scr0:'#10111a',scr1:'#1a1b26',
   paper:'#e4e8f7',parch:'#c0caf5',ink:'#1a1b26',ink2:'#565f89',
   run:'#9ece6a',wait:'#e0af68',bad:'#f7768e',sun:'#e0af68',lamp:'#e0af68',gold:'#e0af68',
   deskTop:'#657099',deskFront:'#464e6e',deskLeg:'#323852',
   door0:'#4c5782',door1:'#6270a3',doorOpen:'#10111a',curtain0:'#b05872',curtain1:'#853e53',winFrame:'#c0caf5',winSill:'#7a85b0',
   aisle0:'#3d4f80',aisle1:'#536ba8',aisleTrim:'#e0af68',sofa0:'#436496',sofa1:'#557cb8',sofaLine:'#344e75',
   loungeRug:'#7aa2f7',loungeRugEdge:'#4d72bf',chair0:'#363c59',chair1:'#292e45',chairBase:'#16161e',
   bossChair0:'#524c8c',bossChair1:'#6d65b5',
   boardBg:'#1a1b26',boardFrame:'#4a5378',boardInk:'#c0caf5',boardInk2:'#9aa5ce',boardBad:'#f7768e',
   vendBody:'#b54a63',vendGlass:'#10111a',shelf0:'#363d5c',shelf1:'#4d5680',
   lampShade:'#e0af68',sel:'#7aa2f7',
   lblBg:'rgba(12,13,20,.92)',lblFg:'#c0caf5',lblRun:'#9ece6a',lblWait:'#e0af68',lblIdle:'#a9b1d6',lblBad:'#f7768e',
   bubRunBg:'#e4e8f7',bubRunFg:'#2c5c1e',bubWaitBg:'#faeccc',bubWaitFg:'#7a500c',bubIdleBg:'#c0caf5',bubIdleFg:'#292e42',bubBadBg:'#fcd4dc',bubBadFg:'#a81e3b',
   codeG:'#9ece6a',codeR:'#f7768e',nightVeil:'rgba(8,10,20,.28)',floorEmptyFg:'#c0caf5'
  }},

 {id:'dracula',name:'Dracula',group:'dark',scheme:'dark',darkOffice:true,
  desc:'Tím tối tương phản cao · nổi bật các trạng thái tức thì',
  swatches:['#282a36','#44475a','#bd93f9','#50fa7b','#ff79c6'],
  pal:{
   ol:'#12131a',wood0:'#2d303d',wood1:'#44475a',wood2:'#6272a4',wood3:'#8a99cc',
   plank0:'#1d1e29',plank1:'#272936',plank2:'#2f3242',wall0:'#2e3142',wall1:'#383c50',wall2:'#252736',
   skirt0:'#494e69',skirt1:'#5d6485',skirtHi:'#7c86b0',skirtLine:'#3c4057',
   trim:'#44475a',trimHi:'#6272a4',trimLo:'#191a24',
   leaf0:'#318c54',leaf1:'#45c470',leaf2:'#50fa7b',pot0:'#96486e',pot1:'#c96596',
   metal0:'#565a73',metal1:'#7f85a6',metal2:'#d6dcf2',scr0:'#14151c',scr1:'#282a36',
   paper:'#f8f8f2',parch:'#dcdfe8',ink:'#282a36',ink2:'#6272a4',
   run:'#50fa7b',wait:'#ffb86c',bad:'#ff6e6e',sun:'#f1fa8c',lamp:'#f1fa8c',gold:'#f1fa8c',
   deskTop:'#717494',deskFront:'#50536e',deskLeg:'#3b3d52',
   door0:'#585b80',door1:'#7276a3',doorOpen:'#161720',curtain0:'#b5598a',curtain1:'#8a3e67',winFrame:'#e6e9f2',winSill:'#8a91b0',
   aisle0:'#5d4585',aisle1:'#795aad',aisleTrim:'#f1fa8c',sofa0:'#5c5896',sofa1:'#736eb8',sofaLine:'#474475',
   loungeRug:'#bd93f9',loungeRugEdge:'#7d5ab8',chair0:'#44475a',chair1:'#343747',chairBase:'#1e1f29',
   bossChair0:'#684899',bossChair1:'#8860c4',
   boardBg:'#21222c',boardFrame:'#6272a4',boardInk:'#f8f8f2',boardInk2:'#cbd0e6',boardBad:'#ff7878',
   vendBody:'#b54a5c',vendGlass:'#161720',shelf0:'#44475a',shelf1:'#6272a4',
   lampShade:'#f1fa8c',sel:'#f1fa8c',
   lblBg:'rgba(18,19,26,.92)',lblFg:'#f8f8f2',lblRun:'#50fa7b',lblWait:'#ffb86c',lblIdle:'#cbd0e6',lblBad:'#ff7878',
   bubRunBg:'#f8f8f2',bubRunFg:'#146e34',bubWaitBg:'#ffedd6',bubWaitFg:'#8f4800',bubIdleBg:'#e1e4ed',bubIdleFg:'#44475a',bubBadBg:'#ffd9d9',bubBadFg:'#a81e1e',
   codeG:'#50fa7b',codeR:'#ff6e6e',nightVeil:'rgba(14,12,24,.26)',floorEmptyFg:'#f8f8f2'
  }},

 {id:'latte',name:'Catppuccin Latte',group:'light',scheme:'light',darkOffice:false,
  desc:'Sáng hiện đại · sàn gỗ sồi sáng gọn mắt ban ngày',
  swatches:['#eff1f5','#ffffff','#4f5773','#1e66f5','#40a02b'],
  pal:{
   ol:'#363a4f',wood0:'#6c6f85',wood1:'#7c7f93',wood2:'#9ca0b0',wood3:'#bcc0cc',
   plank0:'#c4c7d4',plank1:'#d9dce6',plank2:'#e3e6ee',wall0:'#e6e9ef',wall1:'#eff1f5',wall2:'#cfd3de',
   skirt0:'#7287b8',skirt1:'#98a9cf',skirtHi:'#c4cfe6',skirtLine:'#6073a1',
   trim:'#7c839e',trimHi:'#9ea5bf',trimLo:'#4c4f69',
   leaf0:'#318022',leaf1:'#40a02b',leaf2:'#72c25f',pot0:'#a6533c',pot1:'#d26d52',
   metal0:'#7c7f93',metal1:'#9ca0b0',metal2:'#dce0e8',scr0:'#1e2030',scr1:'#363a4f',
   paper:'#ffffff',parch:'#eff1f5',ink:'#3a3d52',ink2:'#5c6078',
   run:'#246e20',wait:'#b56b00',bad:'#c41c3b',sun:'#ffe27a',lamp:'#ffe699',gold:'#df8e1d',
   deskTop:'#f5efe2',deskFront:'#c9bfae',deskLeg:'#9c9384',
   door0:'#8c93ab',door1:'#a8afc4',doorOpen:'#292c3c',curtain0:'#5c82cf',curtain1:'#4263a8',winFrame:'#ffffff',winSill:'#cfd3de',
   aisle0:'#3a5e9c',aisle1:'#537bc2',aisleTrim:'#df8e1d',sofa0:'#4e73b5',sofa1:'#678cd1',sofaLine:'#3c5b91',
   loungeRug:'#7287fd',loungeRugEdge:'#4c5fb8',chair0:'#4c4f69',chair1:'#3a3d52',chairBase:'#292c3c',
   bossChair0:'#3e528c',bossChair1:'#5a73bd',
   boardBg:'#ffffff',boardFrame:'#aeb4c4',boardInk:'#3a3d52',boardInk2:'#5c6078',boardBad:'#c41c3b',
   vendBody:'#c4435c',vendGlass:'#1e2030',shelf0:'#787e96',shelf1:'#979eb5',
   lampShade:'#ffe9b0',sel:'#1e66f5',
   lblBg:'rgba(48,52,70,.9)',lblFg:'#ffffff',lblRun:'#a6e3a1',lblWait:'#f9e2af',lblIdle:'#dce0e8',lblBad:'#ffa3b8',
   bubRunBg:'#ffffff',bubRunFg:'#1f6b24',bubWaitBg:'#fff4d6',bubWaitFg:'#8f5200',bubIdleBg:'#e6e9ef',bubIdleFg:'#5c6078',bubBadBg:'#fde0e5',bubBadFg:'#a81833',
   codeG:'#40a02b',codeR:'#d20f39',nightVeil:'rgba(24,30,54,.18)',floorEmptyFg:'#3a3d52'
  }},

 {id:'matcha',name:'Matcha Washi',group:'light',scheme:'light',darkOffice:false,
  desc:'Giấy ngà Kyoto · không chói lóa, dịu mắt như sổ tay giấy',
  swatches:['#f3f0e2','#faf8ef','#46614a','#8f9c6b','#996600'],
  pal:{
   ol:'#2b3329',wood0:'#465947',wood1:'#5e735c',wood2:'#86997a',wood3:'#b0bf9e',
   plank0:'#c4bfa6',plank1:'#d9d4ba',plank2:'#e3dfc7',wall0:'#ebe6d3',wall1:'#f3f0e2',wall2:'#d1ccb4',
   skirt0:'#6f8a6e',skirt1:'#92ab8f',skirtHi:'#bdcfb8',skirtLine:'#5a7359',
   trim:'#6d7a5e',trimHi:'#8f9e7e',trimLo:'#3d4736',
   leaf0:'#3a703f',leaf1:'#559656',leaf2:'#83bd73',pot0:'#8f5236',pot1:'#bd744e',
   metal0:'#6b7566',metal1:'#939e8d',metal2:'#d8decb',scr0:'#1c241b',scr1:'#324030',
   paper:'#faf8ef',parch:'#f0ecda',ink:'#283327',ink2:'#4e5c4b',
   run:'#256336',wait:'#855600',bad:'#a82c24',sun:'#ffe27a',lamp:'#ffe699',gold:'#c4911d',
   deskTop:'#e8e0c5',deskFront:'#b8ad8c',deskLeg:'#91876a',
   door0:'#8a9e79',door1:'#a6ba93',doorOpen:'#262e23',curtain0:'#c4725a',curtain1:'#99523d',winFrame:'#faf8ef',winSill:'#d1ccb4',
   aisle0:'#4c7353',aisle1:'#67946e',aisleTrim:'#d4a017',sofa0:'#547d67',sofa1:'#6b9980',sofaLine:'#416351',
   loungeRug:'#7fa382',loungeRugEdge:'#537556',chair0:'#475245',chair1:'#353d33',chairBase:'#242b23',
   bossChair0:'#3e5e4b',bossChair1:'#578067',
   boardBg:'#faf8ef',boardFrame:'#aeb59c',boardInk:'#283327',boardInk2:'#4e5c4b',boardBad:'#a82c24',
   vendBody:'#b34f44',vendGlass:'#1c241b',shelf0:'#667359',shelf1:'#869476',
   lampShade:'#ffe9b0',sel:'#d4a017',
   lblBg:'rgba(40,51,39,.9)',lblFg:'#faf8ef',lblRun:'#a7e09d',lblWait:'#ffe082',lblIdle:'#d8decb',lblBad:'#ffa69e',
   bubRunBg:'#faf8ef',bubRunFg:'#1f5c2e',bubWaitBg:'#faf0cf',bubWaitFg:'#7a4f00',bubIdleBg:'#ebe6d3',bubIdleFg:'#4e5c4b',bubBadBg:'#f7dbd7',bubBadFg:'#94211b',
   codeG:'#3f8f4e',codeR:'#b8372e',nightVeil:'rgba(20,32,20,.18)',floorEmptyFg:'#283327'
  }},

 {id:'cyber',name:'Phosphor CRT',group:'special',scheme:'dark',darkOffice:true,
  desc:'Terminal xanh phosphor · phòng máy retro dành cho coder hệ cổ điển',
  swatches:['#0c1710','#163020','#39d976','#f0c648','#c6f7d4'],
  pal:{
   ol:'#040805',wood0:'#112418',wood1:'#1c3b27',wood2:'#28543a',wood3:'#3f7d58',
   plank0:'#0b170f',plank1:'#122419',plank2:'#162b1e',wall0:'#14261b',wall1:'#1a3022',wall2:'#0f1c14',
   skirt0:'#234a32',skirt1:'#2d5c3f',skirtHi:'#47855e',skirtLine:'#1b3826',
   trim:'#224730',trimHi:'#346948',trimLo:'#08120c',
   leaf0:'#1f7a44',leaf1:'#2eb362',leaf2:'#5be88f',pot0:'#47593a',pot1:'#658052',
   metal0:'#284735',metal1:'#457358',metal2:'#8ad1a6',scr0:'#050a07',scr1:'#102618',
   paper:'#d8fce2',parch:'#9ee8b8',ink:'#0c1710',ink2:'#28543a',
   run:'#39d976',wait:'#f0c648',bad:'#ff7b7b',sun:'#f0c648',lamp:'#7ef2a6',gold:'#f0c648',
   deskTop:'#2e5e41',deskFront:'#1e402c',deskLeg:'#142b1d',
   door0:'#234d34',door1:'#326b49',doorOpen:'#070d09',curtain0:'#3b6e52',curtain1:'#284d38',winFrame:'#8dd4a5',winSill:'#4e8765',
   aisle0:'#194a2d',aisle1:'#276e44',aisleTrim:'#f0c648',sofa0:'#1f543b',sofa1:'#2b7050',sofaLine:'#163d2b',
   loungeRug:'#39d976',loungeRugEdge:'#248f4d',chair0:'#1f3b2a',chair1:'#15291d',chairBase:'#0c1710',
   bossChair0:'#20593d',bossChair1:'#2e7d56',
   boardBg:'#0c1710',boardFrame:'#398756',boardInk:'#c6f7d4',boardInk2:'#8dd4a5',boardBad:'#ff7b7b',
   vendBody:'#266642',vendGlass:'#050a07',shelf0:'#1f422d',shelf1:'#2e6143',
   lampShade:'#98f5b8',sel:'#39d976',
   lblBg:'rgba(4,8,5,.94)',lblFg:'#c6f7d4',lblRun:'#39d976',lblWait:'#f0c648',lblIdle:'#8dd4a5',lblBad:'#ff7b7b',
   bubRunBg:'#d8fce2',bubRunFg:'#0c5226',bubWaitBg:'#faf0c8',bubWaitFg:'#6b5200',bubIdleBg:'#b0dec0',bubIdleFg:'#163020',bubBadBg:'#ffd4d4',bubBadFg:'#941a1a',
   codeG:'#39d976',codeR:'#ff7b7b',nightVeil:'rgba(4,12,6,.28)',floorEmptyFg:'#b8f2c8'
  }},

 {id:'hc',name:'High Contrast AAA',group:'special',scheme:'dark',darkOffice:true,
  desc:'Tương phản >= 7:1 · chữ trắng rõ nét trên máy chiếu hoặc màn lóa',
  swatches:['#000000','#161b22','#ffffff','#ffd43b','#56d364'],
  pal:{
   ol:'#000000',wood0:'#161b22',wood1:'#21262d',wood2:'#30363d',wood3:'#6e7681',
   plank0:'#0d1117',plank1:'#161b22',plank2:'#1d232c',wall0:'#1f252e',wall1:'#262d38',wall2:'#161b22',
   skirt0:'#30363d',skirt1:'#3d444d',skirtHi:'#6e7681',skirtLine:'#21262d',
   trim:'#30363d',trimHi:'#6e7681',trimLo:'#0d1117',
   leaf0:'#2ea043',leaf1:'#3fb950',leaf2:'#56d364',pot0:'#9e4429',pot1:'#cc603d',
   metal0:'#484f58',metal1:'#6e7681',metal2:'#d0d7de',scr0:'#000000',scr1:'#161b22',
   paper:'#ffffff',parch:'#e6edf3',ink:'#0d1117',ink2:'#30363d',
   run:'#56d364',wait:'#ffd43b',bad:'#ff7b72',sun:'#ffd43b',lamp:'#ffd43b',gold:'#ffd43b',
   deskTop:'#525a66',deskFront:'#363c45',deskLeg:'#252930',
   door0:'#3d4552',door1:'#545f70',doorOpen:'#000000',curtain0:'#a8423f',curtain1:'#7a2c29',winFrame:'#ffffff',winSill:'#8b949e',
   aisle0:'#304a78',aisle1:'#4669a6',aisleTrim:'#ffd43b',sofa0:'#2f5285',sofa1:'#406cad',sofaLine:'#213c63',
   loungeRug:'#79c0ff',loungeRugEdge:'#478be6',chair0:'#30363d',chair1:'#21262d',chairBase:'#0d1117',
   bossChair0:'#34497a',bossChair1:'#4c68ad',
   boardBg:'#0d1117',boardFrame:'#8b949e',boardInk:'#ffffff',boardInk2:'#dce3ea',boardBad:'#ff7b72',
   vendBody:'#b03a37',vendGlass:'#000000',shelf0:'#30363d',shelf1:'#484f58',
   lampShade:'#ffd43b',sel:'#ffd43b',
   lblBg:'rgba(0,0,0,.95)',lblFg:'#ffffff',lblRun:'#56d364',lblWait:'#ffd43b',lblIdle:'#dce3ea',lblBad:'#ff7b72',
   bubRunBg:'#ffffff',bubRunFg:'#0e5c24',bubWaitBg:'#fff3bf',bubWaitFg:'#664500',bubIdleBg:'#e6edf3',bubIdleFg:'#21262d',bubBadBg:'#ffd6d4',bubBadFg:'#8c1512',
   codeG:'#56d364',codeR:'#ff7b72',nightVeil:'rgba(0,0,0,.3)',floorEmptyFg:'#ffffff'
  }},
];

const THEMES=Object.fromEntries(THEME_LIST.map(t=>[t.id,t]));
const VALID_THEMES=THEME_LIST.map(t=>t.id);
const cleanTheme=v=>Object.hasOwn(THEMES,v)?v:'warm';

function applyThemeTokens(themeId){
 const tid=cleanTheme(themeId),th=THEMES[tid];
 Object.assign(PAL,PAL_BASE,th.pal||{});
 OL=PAL.ol;
 const cols=th.darkOffice?THEME_DARK_COLORS:COLORS_BASE;
 COLORS.splice(0,COLORS.length,...cols);
 const root=typeof document!=='undefined'?document.documentElement:null;
 if(root){
  if(root.dataset)root.dataset.theme=tid;
  if(root.style&&'colorScheme' in root.style)root.style.colorScheme=th.scheme;
 }
 return tid;
}

(()=>{
 let init='warm';
 try{
  const qp=typeof location!=='undefined'?new URLSearchParams(location.search).get('theme'):null;
  const ls=typeof localStorage!=='undefined'?localStorage.getItem('monitor.theme'):null;
  init=cleanTheme(qp||ls||'warm');
 }catch{}
 applyThemeTokens(init);
})();
