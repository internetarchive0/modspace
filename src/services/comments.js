import { HttpError } from '../middleware/errors.js';
const author={select:{id:true,name:true,avatarUrl:true}};
const orderBy=[{createdAt:'asc'},{id:'asc'}];
export function createCommentService(db,findMod){
 const rootComment=async(modId,id)=>{
  const parent=await db.comment.findUnique({where:{id}});
  if(!parent||parent.modId!==modId)throw new HttpError(404,'Комментарий не найден в этой модификации');
  if(parent.parentId!==null)throw new HttpError(400,'Ответ должен относиться к основной ветке комментария');
  return parent;
 };
 return {
  listComments:async(modId,{page,limit})=>{
   await findMod(modId);
   const where={modId,parentId:null};
   const [items,total,totalComments]=await db.$transaction([
    db.comment.findMany({where,skip:(page-1)*limit,take:limit,orderBy:[{createdAt:'desc'},{id:'desc'}],include:{author,_count:{select:{replies:true}},replies:{take:5,orderBy,include:{author}}}}),
    db.comment.count({where}),db.comment.count({where:{modId}})
   ]);
   return {items,total,totalComments,page,limit};
  },
  listReplies:async(modId,commentId,{page,limit})=>{
   await rootComment(modId,commentId);
   const where={modId,parentId:commentId};
   const [items,total]=await db.$transaction([db.comment.findMany({where,skip:(page-1)*limit,take:limit,orderBy,include:{author}}),db.comment.count({where})]);
   return {items,total,page,limit};
  },
  createComment:async(modId,data,user)=>{
   await findMod(modId);if(data.parentId)await rootComment(modId,data.parentId);
   return db.comment.create({data:{modId,authorId:user.id,body:data.body,...(data.parentId?{parentId:data.parentId}:{})},include:{author}});
  },
  deleteComment:async(id,user)=>{
   const comment=await db.comment.findUnique({where:{id}});if(!comment)throw new HttpError(404,'Комментарий не найден');
   if(comment.authorId!==user.id&&user.role!=='admin')throw new HttpError(403,'Можно удалить только собственный комментарий');
   if(!comment.deletedAt)await db.comment.update({where:{id},data:{body:'',deletedAt:new Date()}});
   return {message:'Комментарий удалён'};
  }
 };
}
