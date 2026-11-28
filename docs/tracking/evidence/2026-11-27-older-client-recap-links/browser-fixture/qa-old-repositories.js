export const claimClientPortalAccess=async()=>({contact:{id:'qa-contact'},outcome:'already_claimed'});export const isAuthorizedHost=async()=>false;export const getClientEventRecap=async id=>({event_id:id,title:'EDDY QA — Older client recap',participant_count:0,participation_percentage:null,accuracy_percentage:null,badge_count:null,standings:null});

export const getUserRole=async()=>'client';
